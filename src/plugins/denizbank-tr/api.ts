import crypto from 'crypto-js'
import qs from 'querystring'
import { fetchJson, FetchOptions, FetchResponse } from '../../common/network'
import { WebView } from '../../common/webView'
import { sanitize } from '../../common/sanitize'
import { ui } from '../../common/ui'
import { generateUUID } from '../../common/utils'
import get, { getOptString, getOptNumber } from '../../types/get'
import { BankMessageError, InvalidLoginOrPasswordError, InvalidOtpCodeError, TemporaryError, UserInteractionError } from '../../errors'
import { solveCaptcha } from './captcha'

const PUSH_CHECK_INTERVAL_MS = 5000
const PUSH_ALERT = 'Tamam düğmesine dokunduktan sonra MobilDeniz uygulamasına bir giriş bildirimi gönderilecek. Girişi tamamlamak için bildirimi onaylayın.'
const SMS_PROMPT = 'Cep telefonunuza SMS ile gönderilen doğrulama kodunu girin'
const smsPromptWithPhone = (maskedPhoneNumber: string): string => `Cep telefonunuza (${maskedPhoneNumber}) SMS ile gönderilen doğrulama kodunu girin`
const SMS_FORMAT_PROMPT = 'Doğrulama kodu 6 haneli olmalıdır. Cep telefonunuza gelen SMS şifresini girin'
const PUSH_PENDING = 'MOBILE_NOTIFICATION_ERROR'
const PUSH_REJECTED = new Set(['MOBILE_NOTIFICATION_CANCEL', 'MOBILE_SIGNATURE_CANCEL'])
const PUSH_REJECTED_MESSAGE = 'MobilDeniz uygulamasında giriş bildirimi reddedildi veya iptal edildi. Senkronizasyonu yeniden başlatın ve gelen bildirimi onaylayın.'

// Runs in the bank page, which receives only the source of the function. The production obfuscator may move string
// literals of ordinary code into a helper that the page does not have, so the source is compiled from a string.
// eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
const readVersionInfo = new Function("return typeof globalThis.versionInfo === 'string' ? globalThis.versionInfo : ''") as () => string

type SecondFactor = 'mobileNotification' | 'sms'

function parseSecondFactor (value: string): SecondFactor | undefined {
  return value === 'mobileNotification' || value === 'sms' ? value : undefined
}

export type Session = {
  clientId: string
} | {
  clientId: string
  encryptionKey: string
  token: string
} | {
  clientId: string
  encryptionKey: string
  token: string
  createdDate: Date
  timeoutSeconds: number
}

export interface Preferences {
  login: string
  password: string
}

export interface AccountInfo {
  id: string
  iban: string
  // The `number` of the account; it is the `account` of the cards linked to the account.
  number: string
  name: string
  currency: string
  balance: number
  available: number
}

export interface AccountTransaction {
  id: string
  date: Date
  amount: number
  currency: string
  description: string
  usageType: string
  remainingBalance: number
}

export interface CardInfo {
  guid: string
  name: string
  maskedCardNumber: string
  currency: string
  // The `number` of the account the card uses.
  account: string
}

export interface CardTransaction {
  date: Date
  amount: number
  currency: string
  name: string
  description: string
  usageType: string
}

// Error details and financial data stay visible; authentication and customer identity do not.
function sanitizeLog (value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeLog)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    const sensitive = /^(authorization|cookie|set-cookie|x-token|x-transaction-token|token|encryptionKey|identifier|secret|captchaId|captchaData|captchaByteData|code|applicationVersion|fullName|firstName|lastName|userName|customerName|customerIdentity|customerBirthDate|loginOperatorName|email|phoneNumber|mobilePhoneNumber|address|gibSessionId|hcpSingleSessionToken|hcpSingleSessionId|signature|serialNumberEncrypted|shadowCardNumber|encPhoneNumber|mobileCrushActivationToken|cardHolderName|customerNumber|identityNumber|customerId|customerNo|userId|birthDate|profileImageUrl|authenticatorType|mainCardOwnerName|cardHolder)$/i.test(key)
    // The API sometimes returns full PANs alongside already masked card numbers.
    const fullPan = /^(cardNumber|maskedCardNumber)$/i.test(key) && typeof item === 'string' && /^\d{13,19}$/.test(item)
    return [key, sensitive || /token|password|secret|^enc[A-Z]|^.*(?:phone|email|address)$/i.test(key) || fullPan ? sanitize(item, true) : sanitizeLog(item)]
  }))
}

class SessionExpiredError extends Error {}

class PushExpiredError extends Error {}

type PushVerification = { state: string } & ({ pushVerified: false } | { pushVerified: true, token: string })

function findRejectedCredentials (res: FetchResponse): InvalidLoginOrPasswordError | undefined {
  return res.status === 400 && get(res.body, 'ErrorType') === 1 && get(res.body, 'ErrorCode') === 1912201260 && get(res.body, 'ResponseType') === 11
    ? new InvalidLoginOrPasswordError()
    : undefined
}

function findPushExpiry (res: FetchResponse): PushExpiredError | undefined {
  const message = getOptString(res.body, 'Message')
  if (res.status === 400 && get(res.body, 'ErrorType') === 1 && get(res.body, 'ErrorCode') === 0 && get(res.body, 'ResponseType') === 0 && message != null) {
    return new PushExpiredError(message)
  }
  return undefined
}

function findInvalidSmsOtp (res: FetchResponse): InvalidOtpCodeError | undefined {
  return get(res.body, 'ErrorCode') === 1716
    ? new InvalidOtpCodeError('Girdiğiniz SMS doğrulama kodu hatalı. Senkronizasyonu yeniden başlatarak yeni kod isteyin.')
    : undefined
}

export class DenizBankApi {
  private readonly baseUrl: string
  private readonly encryptionStaticKey: crypto.lib.WordArray
  private readonly onSessionUpdate?: (session: Session) => void

  constructor (options: { baseUrl: string, encryptionStaticKeyBase64: string, onSessionUpdate?: (session: Session) => void }) {
    this.baseUrl = options.baseUrl
    this.onSessionUpdate = options.onSessionUpdate
    this.encryptionStaticKey = crypto.enc.Utf8.parse(Buffer.from(options.encryptionStaticKeyBase64, 'base64').toString('utf8'))
  }

  private getCipherOption (key: crypto.lib.WordArray): Parameters<typeof crypto.AES.decrypt>[2] {
    return {
      mode: crypto.mode.CBC,
      padding: crypto.pad.Pkcs7,
      keySize: 128,
      blockSize: 128,
      iv: key,
      key
    }
  }

  private encrypt (value: string, key: crypto.lib.WordArray): string {
    return crypto.AES.encrypt(value, key, this.getCipherOption(key)).toString()
  }

  private decrypt (value: string, key: crypto.lib.WordArray): string | undefined {
    let decrypted: string
    try {
      decrypted = crypto.AES.decrypt(value, key, this.getCipherOption(key)).toString(crypto.enc.Utf8)
    } catch {
      return undefined
    }
    return decrypted.length > 0 ? decrypted : undefined
  }

  private async fetchApi (
    url: string,
    session?: Session,
    options?: FetchOptions,
    predicate?: (x: FetchResponse) => boolean,
    knownError?: (x: FetchResponse) => Error | undefined
  ): Promise<FetchResponse> {
    const sessionHeaders = (session != null)
      ? {
          'X-Client-Id': session.clientId,
          ...('token' in session ? { 'X-Token': session.token } : {})
        }
      : {}

    const sanitizeOptions: Pick<FetchOptions, 'sanitizeRequestLog' | 'sanitizeResponseLog'> = {
      sanitizeRequestLog: sanitizeLog,
      sanitizeResponseLog: sanitizeLog
    }

    const mergedOptions = (options != null)
      ? {
          ...sanitizeOptions,
          ...options,
          headers: {
            ...(options.body != null && options.body !== '' ? { 'Content-Type': 'application/json-patch+json' } : {}),
            ...(typeof options.headers === 'object' && options.headers != null ? options.headers : {}),
            ...sessionHeaders
          }
        }
      : { ...sanitizeOptions, headers: sessionHeaders }

    const response = await fetchJson(this.baseUrl + url, mergedOptions)

    // This exact expiry state is also handled by the current Janus web interceptor.
    if (response.status === 401 && get(response.body, 'ErrorType') === 1 && get(response.body, 'ResponseType') === 5) {
      throw new SessionExpiredError('Session expired')
    }
    const known = knownError?.(response)
    if (known != null) throw known
    this.validateResponse(response, res => res.ok && get(res.body, 'error') == null && get(res.body, 'ErrorCode') == null)
    const token = response.headers.get('x-token')
    if (session != null && 'token' in session && token != null && token !== '' && token !== session.token) {
      session.token = token
      if ('createdDate' in session) this.onSessionUpdate?.(session)
    }
    if (predicate != null) this.validateResponse(response, predicate)
    return response
  }

  private validateResponse (response: FetchResponse, predicate?: (x: FetchResponse) => boolean): void {
    console.assert((predicate == null) || predicate(response), 'Non-successful response', { status: response.status, body: sanitizeLog(response.body) })
  }

  public async login ({ login, password }: Preferences, isInBackground: boolean, session?: Session): Promise<Session> {
    console.debug('login', sanitize({ session }, true))
    if ((session != null) && 'createdDate' in session) {
      const expirationDate = new Date(session.createdDate.valueOf() + session.timeoutSeconds * 1000)
      console.debug('login', { expirationDate })

      if (expirationDate > new Date()) {
        try {
          await this.extendSession(session)
          console.debug('login', 'extended session')
          return { ...session, createdDate: new Date() }
        } catch (error) {
          if (!(error instanceof SessionExpiredError)) throw error
          console.debug('Saved session was rejected; starting interactive login')
        }
      }
    }

    if (isInBackground) throw new UserInteractionError()
    const applicationVersion = await this.getApplicationVersion()
    session = { clientId: generateUUID() }

    const { token, encryptionKey } = await this.getInitialToken(session)

    session = {
      clientId: session.clientId,
      encryptionKey,
      token
    }

    const { id: captchaId, code: captchaData } = await this.askForCaptcha(session, isInBackground)

    const cryptoKey = crypto.AES.decrypt(
      session.encryptionKey,
      this.encryptionStaticKey,
      this.getCipherOption(this.encryptionStaticKey)
    )

    const { sessionTimeout, authenticatorType } = await this.sendCredentials(
      session,
      this.encrypt(login, cryptoKey),
      this.encrypt(password, cryptoKey),
      this.encrypt(captchaId, cryptoKey),
      captchaData,
      applicationVersion
    )

    const secondFactor = this.parseAuthenticatorType(authenticatorType, cryptoKey)
    console.info('Second-factor authentication type', { secondFactor })

    session.token = secondFactor === 'sms'
      ? await this.confirmWithSms(session, cryptoKey)
      : await this.confirmWithPush(session, cryptoKey)

    return { ...session, createdDate: new Date(), timeoutSeconds: sessionTimeout }
  }

  private parseAuthenticatorType (authenticatorType: string, cryptoKey: crypto.lib.WordArray): SecondFactor {
    const decrypted = this.decrypt(authenticatorType, cryptoKey)
    const secondFactor = decrypted == null ? undefined : parseSecondFactor(decrypted)
    if (secondFactor != null) return secondFactor
    console.assert(false, 'Unsupported second-factor authentication type', {
      authenticatorType: decrypted != null && /^[A-Za-z0-9_-]{1,32}$/.test(decrypted) ? decrypted : '<unreadable>'
    })
    throw new Error('Unsupported second-factor authentication type')
  }

  private async getApplicationVersion (): Promise<string> {
    // The bank's edge filter rejects this document for the application HTTP client ("Request Rejected")
    // and serves it to a browser. A hidden WebView uses the browser stack and does not present the page.
    const view = new WebView()
    const origin = 'https://acikdeniz.denizbank.com'
    try {
      view.navigationPolicy = WebView.createNavigationPolicy(navigation => {
        let allowed = false
        try { allowed = new URL(navigation.url).origin === origin } catch { allowed = false }
        return allowed ? WebView.NavigationAction.LOAD : WebView.NavigationAction.BLOCK
      }, {
        sanitizeRequestLog: { url: true, headers: { authorization: true, cookie: true, 'set-cookie': true, 'x-token': true, referer: true } }
      })
      await view.goto(`${origin}/`, { waitUntil: 'domcontentloaded' })
      const version = await view.evaluate(readVersionInfo)
      console.assert(/^\d{8}\.\d+$/.test(version), 'Could not determine Janus application version')
      return `JanusIB-${version}-`
    } finally {
      try { await view.close() } catch { console.debug('version WebView close failed') }
    }
  }

  private async getCaptcha (session: Session): Promise<{ id: string, captchaByteData: string }> {
    const response = await this.fetchApi('auth/captcha-create', session, {
      method: 'GET'
    }, res => getOptString(res.body, 'id') != null && getOptString(res.body, 'captchaByteData') != null) as FetchResponse & { body: { id: string, captchaByteData: string } }

    return response.body
  }

  private async askForCaptcha (session: Session, isInBackground: boolean): Promise<{ id: string, code: string }> {
    return await solveCaptcha(async () => await this.getCaptcha(session), isInBackground)
  }

  private async getInitialToken (session: Session): Promise<{ token: string, encryptionKey: string }> {
    const response = await this.fetchApi('auth/token', undefined, {
      method: 'POST',
      body: {
        browserAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
        browserName: 'Chrome',
        browserVersion: '136.0.0.0',
        clientDate: new Date()
          .toISOString()
          .replace(/(\d{4}-\d{2}-\d{2}).*/, '$1'),
        clientGMT: '+0000',
        clientTime: new Date()
          .toISOString()
          .replace(/.*(\d{2}:\d{2}:\d{2}).*/, '$1'),
        isMobileBrowser: 0,
        recordTime: new Date().toISOString(),
        screenResolution: '5120x1440',
        code: session.clientId
      }
    }, (res) => {
      return typeof res.body === 'object' &&
      res.body != null &&
      getOptString(res.body, 'token') != null &&
      getOptString(res.body, 'encryptionKey') != null
    }) as { body: { token: string, encryptionKey: string } }

    console.debug('getInitialToken', sanitize(response.body, true))

    return response.body
  }

  private async sendCredentials (session: Session, loginEncrypted: string, passwordEncrypted: string, captchaIdEncrypted: string, captchaData: string, applicationVersion: string): Promise<{ currentTime: Date, sessionTimeout: number, authenticatorType: string }> {
    const response = await this.fetchApi('auth/token', session, {
      method: 'PATCH',
      body: {
        identifier: loginEncrypted,
        captchaId: captchaIdEncrypted,
        secret: passwordEncrypted,
        grantType: 'username',
        applicationVersion: applicationVersion + ('token' in session ? session.token : ''),
        captchaData
      }
    }, res =>
      Number.isFinite(new Date(getOptString(res.body, 'currentTime') ?? '').valueOf()) &&
      Number.isFinite(getOptNumber(res.body, 'sessionTimeout')) &&
      (getOptNumber(res.body, 'sessionTimeout') ?? 0) > 0 &&
      (getOptString(res.body, 'authenticatorType') ?? '') !== '', findRejectedCredentials) as FetchResponse & { body: { currentTime: string, sessionTimeout: number, authenticatorType: string } }

    return {
      currentTime: new Date(response.body.currentTime),
      sessionTimeout: response.body.sessionTimeout,
      authenticatorType: response.body.authenticatorType
    }
  }

  private async confirmWithPush (session: Session, cryptoKey: crypto.lib.WordArray): Promise<string> {
    await ui.alert(PUSH_ALERT)
    const { pushSentId, expiresIn } = await this.sendPush(session)
    console.info('Waiting for sign-in approval in MobilDeniz', { expiresIn })

    const pushIdEncrypted = this.encrypt(pushSentId, cryptoKey)
    const deadline = Date.now() + expiresIn * 1000
    let previousState: string | undefined

    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, PUSH_CHECK_INTERVAL_MS))
      const startedAt = Date.now()
      const log = previousState == null || startedAt >= deadline
      let verification: PushVerification
      try {
        verification = await this.verifyPush(session, pushIdEncrypted, previousState, log, deadline)
      } catch (error) {
        if (error instanceof PushExpiredError) throw new BankMessageError(error.message)
        if (!log) console.debug('verifyPush', 'request failed', { ms: Date.now() - startedAt })
        throw error
      }
      previousState = verification.state
      if (verification.pushVerified) {
        return verification.token
      }
      if (Date.now() >= deadline) {
        throw new TemporaryError(`MobilDeniz giriş bildirimi süre içinde onaylanmadı. Senkronizasyonu yeniden başlatın ve gelen bildirimi ${expiresIn} saniye içinde onaylayın.`)
      }
    }
  }

  private async sendPush (session: Session): Promise<{ pushSentId: string, maskedPhoneNumber: string, expiresIn: number }> {
    const response = await this.fetchApi('auth/otp?isMobileNotification=true', session, {
      method: 'POST',
      body: '',
      headers: {
        'Content-Type': 'text/plain;charset=UTF-8'
      }
    }, (res) => {
      return typeof res.body === 'object' &&
      res.body != null &&
      getOptString(res.body, 'pushSentId') != null &&
      getOptString(res.body, 'maskedPhoneNumber') != null &&
      Number.isFinite(getOptNumber(res.body, 'expiresIn')) &&
      (getOptNumber(res.body, 'expiresIn') ?? 0) > 0
    }) as { body: { pushSentId: string, maskedPhoneNumber: string, expiresIn: number } }

    console.debug('sendPush', sanitizeLog(response.body))

    return response.body
  }

  private async verifyPush (session: Session, pushIdEncrypted: string, previousState: string | undefined, log: boolean, deadline: number): Promise<PushVerification> {
    const response = await this.fetchApi('auth/token?validationType=mobileNotification', session, {
      method: 'PATCH',
      body: {
        code: pushIdEncrypted
      },
      log
    }, res => typeof get(res.body, 'isSuccess') === 'boolean', res => {
      const error = findPushExpiry(res)
      if (error != null) console.debug('verifyPush', sanitizeLog({ body: res.body, headers: res.headers }))
      return error
    }) as FetchResponse & { body: { isSuccess: boolean } }

    const errorMessage = getOptString(response.body, 'errorMessage')
    const state = JSON.stringify([response.body.isSuccess, errorMessage])
    if (log || Date.now() >= deadline || state !== previousState) {
      console.debug('verifyPush', sanitizeLog({ body: response.body, headers: response.headers }))
    }

    if (response.body.isSuccess) {
      const token = response.headers.get('x-token')
      console.assert(token != null && token !== '', 'Missing token after push confirmation')
      return { state, pushVerified: true, token: token as string }
    }

    if (errorMessage != null && PUSH_REJECTED.has(errorMessage)) {
      throw new TemporaryError(PUSH_REJECTED_MESSAGE)
    }
    console.assert(errorMessage === PUSH_PENDING, 'Unexpected push verification state', { errorMessage: sanitizeLog(errorMessage) })
    return { state, pushVerified: false }
  }

  private async confirmWithSms (session: Session, cryptoKey: crypto.lib.WordArray): Promise<string> {
    const { maskedPhoneNumber, expiresIn } = await this.sendSmsOtp(session)
    console.info('Waiting for SMS code entry', { expiresIn })

    const deadline = expiresIn != null && Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : undefined
    for (let attempt = 0; ; attempt++) {
      const input = await ui.readLine(attempt === 0
        ? (maskedPhoneNumber == null ? SMS_PROMPT : smsPromptWithPhone(maskedPhoneNumber))
        : SMS_FORMAT_PROMPT, { inputType: 'number' })
      const otpCode = input?.trim() ?? ''
      if (otpCode === '') {
        throw new InvalidOtpCodeError('SMS doğrulama kodu boş bırakılamaz.')
      }
      if (deadline != null && Date.now() >= deadline) {
        throw new InvalidOtpCodeError('SMS doğrulama kodunun süresi doldu. Senkronizasyonu yeniden başlatarak yeni kod isteyin.')
      }
      if (attempt >= 2 || /^\d{6}$/.test(otpCode)) {
        return await this.verifySmsOtp(session, this.encrypt(otpCode, cryptoKey))
      }
    }
  }

  private async sendSmsOtp (session: Session): Promise<{ maskedPhoneNumber: string | undefined, expiresIn: number | undefined }> {
    const response = await this.fetchApi('auth/otp', session, {
      method: 'POST',
      body: '',
      headers: {
        'Content-Type': 'text/plain;charset=UTF-8'
      }
    }, (res) => typeof res.body === 'object' && res.body != null) as FetchResponse & { body: { maskedPhoneNumber?: string, expiresIn?: number } }

    console.debug('sendSmsOtp', sanitizeLog(response.body))

    return {
      maskedPhoneNumber: getOptString(response.body, 'maskedPhoneNumber'),
      expiresIn: getOptNumber(response.body, 'expiresIn')
    }
  }

  private async verifySmsOtp (session: Session, otpEncrypted: string): Promise<string> {
    const response = await this.fetchApi('auth/token?validationType=sms', session, {
      method: 'PATCH',
      body: {
        code: otpEncrypted
      }
    }, res => res.body == null || (typeof res.body === 'object' && get(res.body, 'isSuccess') !== false), findInvalidSmsOtp)

    const token = response.headers.get('x-token')
    console.assert(token != null && token !== '', 'Missing token after SMS confirmation')
    return token as string
  }

  private async extendSession (session: Session): Promise<void> {
    await this.fetchApi('auth/session-extension', session)
  }

  public async fetchCards (session: Session): Promise<CardInfo[]> {
    const response = await this.fetchApi(
      'cards?isVirtualDebitCardInclude=true',
      session,
      undefined,
      (res) => typeof res.body === 'object' && res.body != null
    ) as FetchResponse & { body: Record<string, unknown> }
    console.assert(get(response.body, 'ErrorType') == null, 'Invalid cards response')

    const cardIds = Object.values(response.body).reduce<CardInfo[]>((acc, cardResponse) => {
      if (typeof cardResponse === 'object' && cardResponse != null) {
        for (const prop of Object.values(cardResponse)) {
          if (Array.isArray(prop)) {
            for (const cardInfo of prop) {
              if (typeof cardInfo === 'object' && cardInfo != null && 'guid' in cardInfo) {
                acc.push({
                  guid: cardInfo.guid,
                  name: cardInfo.name,
                  maskedCardNumber: cardInfo.maskedCardNumber,
                  currency: cardInfo.currency,
                  account: cardInfo.account
                })
              }
            }
          }
        }
      }

      return acc
    }, [])

    console.debug('fetchCards', sanitize({ cardIds }, true))

    return cardIds
  }

  public async fetchCardTransactions (
    session: Session,
    cardId: string,
    fromDate: Date,
    toDate?: Date): Promise<CardTransaction[]> {
    const response = await this.fetchApi(
      `cards/new-debitcard-transactions/${cardId}?${qs.stringify({
        startTime: fromDate.toISOString(),
        endTime: toDate?.toISOString()
      })}`,
      session,
      undefined,
      res => Array.isArray(get(res.body, 'selectedCardIntermRecordList.intermRecordList'))
    ) as FetchResponse & {
      body: {
        selectedCardIntermRecordList: {
          intermRecordList: Array<Record<string, unknown>>
        }
      }
    }

    console.debug('fetchCardTransactions', sanitize(response.body, true))

    return response.body.selectedCardIntermRecordList.intermRecordList.map(t => ({
      currency: t.currency as string,
      amount: -(t.transactionAmount as number),
      description: t.description as string,
      date: new Date(t.orgTransactionDate as string),
      name: t.transactionName as string,
      usageType: t.usageType as string
    }))
  }

  public async fetchAccounts (session: Session): Promise<AccountInfo[]> {
    const response = await this.fetchApi(
      'accounts',
      session,
      undefined,
      (res) => typeof res.body === 'object' && res.body != null && Array.isArray(get(res.body, 'accounts')) && (get(res.body, 'accounts') as unknown[]).length > 0
    ) as FetchResponse & { body: { accounts: Array<Record<string, unknown>> } }
    console.debug('fetchAccounts', sanitize(response.body, true))
    return response.body.accounts.map(a => ({
      id: a.id as string,
      iban: a.iban as string,
      number: a.number as string,
      currency: a.currencyCode as string,
      name: a.name as string,
      balance: a.balance as number,
      available: a.availableBalance as number
    }))
  }

  public async fetchTransactions (session: Session, accountId: string, fromDate: Date, toDate?: Date): Promise<AccountTransaction[]> {
    const respose = await this.fetchApi(
    `accounts/${accountId}/activities?${qs.stringify({
      startTime: fromDate.toISOString(),
      endTime: toDate?.toISOString()
    })}`,
    session, undefined, res => Array.isArray(get(res.body, 'activities'))) as FetchResponse & { body: { activities: Array<Record<string, unknown>> } }

    console.debug('fetchTransactions', sanitize(respose.body, true))

    return respose.body.activities.map(t => ({
      id: t.uniqueTransactionId as string,
      date: new Date(t.time as string),
      amount: t.amount as number,
      currency: t.currencyCode as string,
      description: t.description as string,
      usageType: t.usageType as string,
      remainingBalance: t.remainingBalance as number
    }))
  }
}

export function createDenizBankApi (onSessionUpdate?: (session: Session) => void): DenizBankApi {
  return new DenizBankApi({
    baseUrl: 'https://acikdeniz.denizbank.com/Janus/api/',
    encryptionStaticKeyBase64: 'U0tob0FBeWRTWWltQ1NpSw==',
    onSessionUpdate
  })
}

export const denizBankApi = createDenizBankApi()
