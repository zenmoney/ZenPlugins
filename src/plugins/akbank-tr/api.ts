import { FetchFunc } from '../../common/network'
import { generateUUID } from '../../common/utils'
import { getOptArray, getOptBoolean, getOptNumber, getOptString } from '../../types/get'
import { createDeviceNonce, encryptAuth, encryptLogin } from './crypto'
import { bankDateText, bankIdentifier, readBankDate, readBankDay } from './converters'
import { AkbankFetchApi, APP_VERSION } from './fetchApi'
import { AccountFetchParams, AuthSession, DeviceIdentity, FirstFactor, Preferences } from './types'

const MAX_TRANSACTION_PAGES = 100
const ISTANBUL_UTC_OFFSET_MS = 3 * 60 * 60 * 1000
const DEPOSIT_STATEMENT_PATH = 'Mobile/MobileDeposit/DepositAccountStatement2'
const DEPOSIT_STATEMENT_NEXT_PATH = 'Mobile/MobileDeposit/DepositAccountStatement8'
const AUTH_TYPE = 'MBL-RTL-SMR-MBB'
const OTHER_AUTH_TYPE = 'MBB'

export class AkbankApi {
  private readonly identity: DeviceIdentity
  private readonly fetchApi: AkbankFetchApi
  private deviceClientId?: string
  private tripleDesKey?: string

  constructor (options: {
    identity: DeviceIdentity
    fetch?: FetchFunc
    session?: AuthSession
  }) {
    this.identity = options.identity
    this.fetchApi = new AkbankFetchApi({ identity: options.identity, fetch: options.fetch, session: options.session })
    this.deviceClientId = options.session?.deviceClientId
    this.tripleDesKey = options.session?.tripleDesKey
  }

  async beginColdAuth (preferences: Preferences): Promise<FirstFactor> {
    const secureServerType = await this.fetchApi.checkSecureServerStatus(preferences.login, this.deviceOs())
    console.info('Akbank secure-server status', { secureServerType })
    console.assert(secureServerType !== 'Seal' && secureServerType !== 'SealOctopus',
      'Akbank requires its secure-server login for this customer', { secureServerType })
    const loginType = preferences.login.length === 11 ? 'TCKN' : 'MBB'
    const body = await this.fetchApi.request(
      'Mobile/MobileDirektAuthentication/DirektAuthentication1',
      {
        ...(loginType === 'TCKN' ? { tckn: preferences.login, mbb: null } : { tckn: null, mbb: preferences.login }),
        PushNotificationToken: null,
        isNfc: false,
        navigationParameters: null,
        ...this.authFields(loginType, true)
      },
      {
        igsEnc: encryptAuth(preferences.password, this.identity.clientUid),
        crystalHeader: true,
        emptyLoginHeader: true
      }
    )
    console.assert(getOptBoolean(body, 'isCaptchaRequired') !== true, 'Akbank requested an unsupported captcha challenge', {
      isCaptchaRequired: getOptBoolean(body, 'isCaptchaRequired'),
      isPhoneNumberRequired: getOptBoolean(body, 'isPhoneNumberRequired')
    })
    console.assert(getOptBoolean(body, 'isPhoneNumberRequired') !== true, 'Akbank requested an unsupported phone-number selection', {
      isPhoneNumberRequired: getOptBoolean(body, 'isPhoneNumberRequired')
    })
    console.assert(getOptBoolean(body, 'isSmsSend') === true, 'Akbank did not enter the supported SMS verification state', {
      isSmsSend: getOptBoolean(body, 'isSmsSend'),
      hardOtpFlag: getOptBoolean(body, 'hardOtpFlag'),
      otpIdPresent: isNonBlank(getOptString(body, 'otpId'))
    })
    const customerNo = readCustomerNo(body)
    if (customerNo === undefined) console.info('Akbank first login response has no customer number', { loginType })
    return {
      customerNo: customerNo ?? (loginType === 'MBB' ? preferences.login : null),
      tokenSessionId: this.fetchApi.getTokenSessionId()
    }
  }

  async verifySmsOtp (firstFactor: FirstFactor, otp: string): Promise<AuthSession> {
    console.assert(firstFactor.tokenSessionId === this.fetchApi.getTokenSessionId(), 'Akbank SMS verification session changed unexpectedly')
    const body = await this.fetchApi.request('Mobile/MobileDirektAuthentication/DirektAuthentication2', {
      mbb: firstFactor.customerNo,
      hardOtpEnc: null,
      hceActiveDemo: false,
      isMCADummyRequest: false,
      employeeVersionFlag: false,
      otpEnc: encryptAuth(otp, this.identity.clientUid),
      softOtpEnc: null,
      captchaEnc: null,
      phoneNumber: null,
      countryCallingCodeId: null,
      kullAdiEnc: null,
      clientUID: this.identity.clientUid,
      deviceOs: null,
      isCracked: null,
      userAgent: null,
      channelType: null,
      deviceType: null,
      carrier: null,
      imei: null,
      connectionType: null,
      deviceOsType: null,
      deviceVersion: null,
      softOtpFlag: null,
      channelKey: null,
      hardOtpFlag: null,
      androidUID: null,
      singleFactorStatus: null,
      singleFactorLoginType: null,
      decreaseTime: null,
      flowId: null,
      authorizationId: null
    })
    this.updateRegistration(body)
    return this.getSession()
  }

  async hotLogin (password: string): Promise<AuthSession> {
    console.assert(isNonBlank(this.deviceClientId) && isNonBlank(this.tripleDesKey), 'Akbank stored device authorization is incomplete')
    const deviceClientId = this.deviceClientId as string
    const tripleDesKey = this.tripleDesKey as string
    const body = await this.fetchApi.request(
      'Mobile/MobileDirektLogin/DirektLogin1',
      {
        clientDeviceID: deviceClientId,
        changeKey: true,
        smartPhoneDeviceClientID: null,
        hceActiveDemo: false,
        clientDeviceIDWithTimeStamp: encryptLogin(`${Date.now()}${deviceClientId}`, tripleDesKey),
        faceRecognitionFlag: false,
        hasFaceData: false,
        employeeVersionFlag: false,
        isNfc: false,
        navigationParameters: null,
        captchaEnc: null,
        phoneNumber: null,
        countryCallingCodeId: null,
        kullAdiEnc: null,
        clientUID: this.identity.clientUid,
        deviceOs: this.deviceOs(),
        isCracked: '0',
        userAgent: null,
        channelType: OTHER_AUTH_TYPE,
        deviceType: 'SMARTPHONE',
        carrier: '',
        imei: this.identity.clientUid,
        connectionType: 'WIFI',
        deviceOsType: 'Android',
        deviceVersion: APP_VERSION,
        softOtpFlag: null,
        channelKey: AUTH_TYPE,
        hardOtpFlag: false,
        androidUID: null,
        singleFactorStatus: null,
        singleFactorLoginType: null,
        decreaseTime: false,
        flowId: null,
        authorizationId: null
      },
      { igsEnc: encryptLogin(password, tripleDesKey), storedRegistration: true }
    )
    this.updateRegistration(body)
    return this.getSession()
  }

  async fetchAccounts (): Promise<unknown> {
    return await this.fetchApi.request('Mobile/MobileAllAccounts/MobileAllAccounts3', {
      variables: null,
      activeTab: null,
      refreshNow: null
    })
  }

  async fetchTransactions (
    params: AccountFetchParams,
    fromDate: Date,
    toDate?: Date
  ): Promise<unknown[]> {
    if (params.type === 'deposit') return await this.fetchDepositTransactions(params.accountId, fromDate, toDate)
    if (params.type === 'prepaid') return []
    return await this.fetchCreditCardTransactions(params.cardId, params.isAdditionalCard, fromDate, toDate)
  }

  getSession (): AuthSession {
    console.assert(isNonBlank(this.deviceClientId) && isNonBlank(this.tripleDesKey), 'Akbank authorization artifacts are incomplete')
    return {
      version: 1,
      ...this.identity,
      deviceClientId: this.deviceClientId as string,
      tripleDesKey: this.tripleDesKey as string,
      tokenSessionId: this.fetchApi.getTokenSessionId()
    }
  }

  private async fetchDepositTransactions (accountId: string, fromDate: Date, toDate?: Date): Promise<unknown[]> {
    const operations: unknown[] = []
    // DepositAccountStatement2 requires concrete date-only bounds (`date1`, `date2`). A nullish `toDate` imposes
    // no upper-date filter on the result, so `toDate ?? new Date()` requests up to the bank's current date in
    // Istanbul time (UTC+3, no DST since 2016) to cover all recorded operations. Returned zone-less dates stay in
    // the runtime's local zone (`readBankDate`) until a real statement confirms the server's processing zone.
    let body = await this.fetchApi.request(DEPOSIT_STATEMENT_PATH, {
      accountId,
      date1: formatDate(fromDate),
      date2: formatDate(toDate ?? new Date()),
      minSrgTutar: '',
      maxSrgTutar: '',
      narHareketiGosterme: false,
      aciklama: ''
    })
    let pages = 1
    for (;;) {
      operations.push(...(getOptArray(body, 'accountExtractList') ?? []))
      if (getOptBoolean(body, 'devamFlag') !== true) return operations
      console.assert(pages < MAX_TRANSACTION_PAGES, 'Akbank deposit transaction pagination limit exceeded', {
        accountId,
        page: pages
      })
      body = await this.fetchApi.request(DEPOSIT_STATEMENT_NEXT_PATH, {})
      pages += 1
    }
  }

  private async fetchCreditCardTransactions (
    cardId: string,
    isAdditionalCard: boolean,
    fromDate: Date,
    toDate?: Date
  ): Promise<unknown[]> {
    const first = await this.fetchCreditCardStatement(cardId, isAdditionalCard, null)
    const operations = [...(getOptArray(first, 'transactionsWithinPeriod') ?? [])]
    const statementDates = extractStatementDates(getOptArray(first, 'CutOffDateArr') ?? [])
    for (const statementDate of statementDates) {
      const parsed = readBankDate(statementDate)
      if (parsed !== null && parsed.getTime() < fromDate.getTime() - 40 * 24 * 60 * 60 * 1000) continue
      const body = await this.fetchCreditCardStatement(cardId, isAdditionalCard, statementDate)
      operations.push(...(getOptArray(body, 'transactionsWithinPeriod') ?? []))
    }
    const pending = await this.fetchPendingCreditCardTransactions(cardId, isAdditionalCard)
    operations.push(...pending)
    // The requested interval is inclusive by day. `startDate` reaches the plugin as UTC midnight of the chosen day
    // (`preferences.xml`), so a bound is read in UTC; the upper bound also covers its local day, because a bound
    // built as local midnight reads a day early east of UTC.
    const fromDay = utcDay(fromDate)
    const toDay = toDate == null ? undefined : Math.max(utcDay(toDate), localDay(toDate))
    return deduplicateOperations(operations).filter(operation => {
      const day = readBankDay(bankDateText(operation, true, ''))
      return day === null || (day >= fromDay && (toDay === undefined || day <= toDay))
    })
  }

  private async fetchCreditCardStatement (
    cardId: string,
    isAdditionalCard: boolean,
    cutOffDate: string | null
  ): Promise<unknown> {
    return await this.fetchApi.request('Mobile/MobileCreditCards/CreditCardExtract2', {
      dtTarih: cutOffDate,
      creditCardId: cardId,
      IsAdditionalCard: isAdditionalCard,
      isOpenBankingCard: false,
      PushVariables: null
    })
  }

  private async fetchPendingCreditCardTransactions (
    cardId: string,
    isAdditionalCard: boolean
  ): Promise<unknown[]> {
    const body = await this.fetchApi.request('Mobile/MobileCreditCards/CreditCardExtract1', {
      creditCardId: cardId,
      variables: null,
      getPendingProvisions: 'Y',
      getVirtualCardInformation: 'Y',
      getIncomingInstallments: 'N',
      IsAdditionalCard: isAdditionalCard,
      PushVariables: null,
      isOpenBankingCard: false,
      isTriggerOpenBankingRefresh: false
    })
    return getOptArray(body, 'transactionsWithinPeriod') ?? []
  }

  private deviceOs (): string {
    const manufacturer = ZenMoney.device?.manufacturer?.trim().toUpperCase()
    const model = manufacturer === undefined || manufacturer === '' ? this.identity.model : `${manufacturer} ${this.identity.model}`
    return `ANDROID 15|V${APP_VERSION}|${model}|TR|${createDeviceNonce(this.identity.clientUid)}|${this.identity.model}`
  }

  private authFields (channelType: string, hardOtpFlag = false): Record<string, unknown> {
    return {
      captchaEnc: null,
      phoneNumber: null,
      countryCallingCodeId: null,
      kullAdiEnc: null,
      clientUID: this.identity.clientUid,
      deviceOs: this.deviceOs(),
      isCracked: '0',
      userAgent: createUserAgent(this.identity.model),
      channelType,
      deviceType: 'SMARTPHONE',
      carrier: '',
      imei: this.identity.clientUid,
      connectionType: 'WIFI',
      deviceOsType: 'Android',
      deviceVersion: APP_VERSION,
      softOtpFlag: 'True',
      channelKey: null,
      hardOtpFlag,
      androidUID: this.identity.clientUid,
      singleFactorStatus: null,
      singleFactorLoginType: null,
      decreaseTime: false,
      flowId: null,
      authorizationId: null
    }
  }

  private updateRegistration (body: unknown): void {
    const deviceClientId = getOptString(body, 'deviceClientID') ?? getOptString(body, 'deviceClientId')
    const tripleDesKey = getOptString(body, 'code')
    console.assert(isNonBlank(deviceClientId) && isNonBlank(tripleDesKey), 'Akbank authorization response is missing device registration artifacts', {
      hasDeviceClientId: isNonBlank(deviceClientId),
      hasTripleDesKey: isNonBlank(tripleDesKey),
      hasSessionToken: isNonBlank(getOptString(body, 'tokenSessionID')) || isNonBlank(getOptString(body, 'tokenSessionId'))
    })
    this.deviceClientId = deviceClientId
    this.tripleDesKey = tripleDesKey
  }
}

export function createDeviceIdentity (): DeviceIdentity {
  return {
    clientUid: generateUUID().replace(/-/g, '').slice(0, 16).toLowerCase(),
    model: normalizeDeviceModel(ZenMoney.device?.model)
  }
}

const WEBVIEW_CHROME_VERSION = '158.0.0.0'

function createUserAgent (model: string): string {
  return `Mozilla/5.0 (Linux; Android 15; ${model}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${WEBVIEW_CHROME_VERSION} Mobile Safari/537.36`
}

function normalizeDeviceModel (value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') return 'Pixel 8'
  const normalized = value.replace(/[^\w .-]/g, '').trim().slice(0, 40)
  return normalized === '' ? 'Pixel 8' : normalized
}

function formatDate (date: Date): string {
  console.assert(!Number.isNaN(date.getTime()), 'Akbank transaction request date is invalid')
  // The endpoint filters by the bank's own calendar dates, so a bound is read in Istanbul (UTC+3 all year, no DST
  // since 2016), not in UTC or in the host zone the official app sends its screen dates from.
  const bankDate = new Date(date.getTime() + ISTANBUL_UTC_OFFSET_MS)
  const year = bankDate.getUTCFullYear()
  const month = String(bankDate.getUTCMonth() + 1).padStart(2, '0')
  const day = String(bankDate.getUTCDate()).padStart(2, '0')
  return `${day}/${month}/${year}`
}

function utcDay (date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function localDay (date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function extractStatementDates (items: unknown[]): string[] {
  const dates = items.flatMap(item => {
    const value = getOptString(item, 'Value') ?? getOptString(item, 'value') ??
      getOptString(item, 'Key') ?? getOptString(item, 'key')
    return value === undefined ? [] : [value]
  })
  return Array.from(new Set(dates.filter(value => value.trim() !== ''))).sort()
}

function deduplicateOperations (operations: unknown[]): unknown[] {
  const seen = new Set<string>()
  return operations.filter(operation => {
    const key = bankIdentifier(operation)
    if (key === null) return true
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function readCustomerNo (body: unknown): string | undefined {
  const value = getOptString(body, 'customerNo') ?? getOptNumber(body, 'customerNo')
  if (typeof value === 'string') return value.trim() === '' ? undefined : value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  return undefined
}

function isNonBlank (value?: string): value is string {
  return value !== undefined && value.trim() !== ''
}
