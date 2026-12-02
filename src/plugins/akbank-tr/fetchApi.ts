import { splitCookiesString } from 'set-cookie-parser'
import { fetch as fetchNetwork, FetchFunc, FetchOptions, FetchResponse, ParseError } from '../../common/network'
import { generateUUID } from '../../common/utils'
import { getOptArray, getOptBoolean, getOptString } from '../../types/get'
import { createCrystalHeader } from './crypto'
import { AuthSession, DeviceIdentity, StoredSessionRejectionContext, StoredSessionRejectedError } from './types'

export const APP_VERSION = '4.72.0'
const BASE_URL = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/'
const ENTRY_POINT_URL = `${BASE_URL}EntryPointService/EntryPointJson`
const BFF_BASE_URL = 'https://apimobile.akbank.com.tr/'
const SECURE_SERVER_STATUS_URL = `${BFF_BASE_URL}splash/v4/secureserversessionless/status/active`
const OKHTTP_USER_AGENT = 'okhttp/4.12.0'

const REQUEST_LOG_MASK = {
  headers: {
    Authorization: true,
    Cookie: true,
    DeviceID: true,
    'X-Akbank-Session-Id': true,
    crystalKyberEncryptionKey: true
  },
  body: {
    input: true,
    tokenSessionId: true,
    igsEnc: true,
    captchaEnc: true,
    kullAdiEnc: true,
    mbb: true,
    tckn: true,
    clientUID: true,
    deviceOs: true,
    imei: true,
    androidUID: true,
    otpEnc: true,
    softOtpEnc: true,
    hardOtpEnc: true,
    clientDeviceID: true,
    smartPhoneDeviceClientID: true,
    clientDeviceIDWithTimeStamp: true
  }
}

const RESPONSE_LOG_MASK = {
  headers: {
    'set-cookie': true,
    Authorization: true
  },
  body: sanitizeResponseBody
}

const SENSITIVE_RESPONSE_KEYS = new Set([
  'entrypointjsonresult',
  'accesstoken',
  'access_token',
  'activationtoken',
  'tokensessionid',
  'code',
  'deviceclientid',
  'pilotencid',
  'adsoyad',
  'dogtar',
  'welcomenameappeal',
  'welcomenameinitials',
  'tckn',
  'vkn',
  'customerno',
  'mbb',
  'sifretel',
  'formattedsifretel',
  'gsmnolistesi',
  'email',
  'fullname',
  'cardownername',
  'maskfullname',
  'cardno',
  'digitalcardno',
  'kartno',
  'cvenc',
  'kartsahibi',
  'groupadsoyad',
  'phonenumber',
  'securitypics',
  'securityimage',
  'codevosignedconfig'
])

// The status request carries the typed login and the device id, and nothing that authenticates.
const STATUS_REQUEST_LOG_MASK = {
  headers: {
    Authorization: true,
    Cookie: true,
    DeviceID: true
  },
  body: {
    customerId: true,
    deviceId: true,
    deviceOs: true,
    pilotEncId: true
  }
}

export interface RequestOptions {
  crystalHeader?: boolean
  emptyLoginHeader?: boolean
  igsEnc?: string | null
  storedRegistration?: boolean
}

export class AkbankFetchApi {
  private readonly identity: DeviceIdentity
  private readonly fetch: FetchFunc
  private tokenSessionId?: string
  private readonly gatewayCookies = new Map<string, string>()

  private readonly preLoginSessionId = generateUUID().replace(/-/g, '5').toUpperCase()

  constructor (options: {
    identity: DeviceIdentity
    fetch?: FetchFunc
    session?: AuthSession
  }) {
    this.identity = options.identity
    this.fetch = options.fetch ?? fetchNetwork
    this.tokenSessionId = options.session?.tokenSessionId
  }

  async request (
    path: string,
    fields: Record<string, unknown>,
    options: RequestOptions = {}
  ): Promise<unknown> {
    const request = {
      deviceTimestamp: String(Date.now()),
      igsEnc: options.igsEnc ?? null,
      isScreenMirroring: false,
      secureServerFingerprint: null,
      CallbackFunctionId: null,
      confirmationType: null,
      coordinates: null,
      isBusy: false,
      isNativeFlag: 'true',
      language: 'tr-TR',
      NextTransactionUrl: path,
      tokenSessionId: this.getSessionId(),
      ...fields,
      input: null
    }
    const innerRequest = JSON.stringify(request)
    const body = { ...request, input: innerRequest }
    const headers: Record<string, string> = {
      Accept: '*/*',
      'Accept-Encoding': 'gzip',
      'Accept-Language': 'TR',
      'Content-Type': 'application/json',
      ...this.deviceHeaders(),
      ...this.gatewayCookieHeaders(ENTRY_POINT_URL)
    }
    headers['X-Akbank-Session-Id'] = this.getSessionId()
    if (options.emptyLoginHeader === true) headers.login_header = '""'
    if (options.crystalHeader === true) headers.crystalKyberEncryptionKey = createCrystalHeader(innerRequest)

    const requestOptions: FetchOptions & { cookies: 'omit' } = {
      method: 'POST',
      headers,
      body,
      stringify: JSON.stringify,
      parse: parseResponse,
      sanitizeRequestLog: REQUEST_LOG_MASK,
      sanitizeResponseLog: RESPONSE_LOG_MASK,
      cookies: 'omit'
    }
    const response = await this.fetch(ENTRY_POINT_URL, requestOptions)
    this.captureGatewayCookie(ENTRY_POINT_URL, response)
    console.assert(response.status >= 200 && response.status < 300, 'Unexpected Akbank HTTP response', {
      path,
      status: response.status,
      errorCode: getOptString(response.body, 'ErrorCode')
    })
    if (options.storedRegistration === true) {
      const rejection = storedRegistrationRejection(response.body)
      if (rejection !== null) throw new StoredSessionRejectedError(rejection)
    }
    const isError = getOptBoolean(response.body, 'IsError') ?? getOptBoolean(response.body, 'isError') ?? false
    const errorCode = getOptString(response.body, 'ErrorCode')
    console.assert(!isError && !hasErrorCode(errorCode), 'Akbank returned an unexpected API error', {
      path,
      errorCode,
      errorMessage: getOptString(response.body, 'ErrorMessage') ?? getOptString(response.body, 'errorMessage'),
      nextTransactionUrl: getOptString(response.body, 'NextTransactionUrl')
    })
    const dialogs = getOptArray(response.body, 'DialogBoxes') ?? getOptArray(response.body, 'dialogBoxes') ?? []
    const hasBlockingDialog = dialogs.some(dialog => getOptString(dialog, 'Type') === 'Blocker')
    console.assert(!hasBlockingDialog, 'Akbank returned a blocking bank response', {
      path,
      messageCodes: (getOptArray(response.body, 'MessageList') ?? [])
        .map(message => getOptString(message, 'Code'))
        .filter((code): code is string => code !== undefined)
    })
    const token = getOptString(response.body, 'tokenSessionID') ?? getOptString(response.body, 'tokenSessionId')
    if (isNonBlank(token)) this.tokenSessionId = token
    return response.body
  }

  async checkSecureServerStatus (login: string, deviceOs: string): Promise<string | undefined> {
    try {
      const requestOptions: FetchOptions & { cookies: 'omit' } = {
        method: 'POST',
        headers: { ...this.bffHeaders(), ...this.gatewayCookieHeaders(SECURE_SERVER_STATUS_URL) },
        body: {
          appVersion: APP_VERSION,
          customerId: login,
          userIdType: login.length === 11 ? 'TCKN' : 'MBB',
          firmUserId: null,
          deviceId: this.identity.clientUid,
          pilotEncId: '',
          language: 'tr-TR',
          deviceOs,
          platform: 'ANDROID',
          feature: null,
          confirmationType: null,
          isBusy: false,
          ivnId: null,
          otpId: null,
          signature: null,
          transactionInfo: null,
          transactionVerificationId: null,
          deviceTimestamp: String(Date.now()),
          igsEnc: null,
          isScreenMirroring: false,
          secureServerFingerprint: null
        },
        stringify: JSON.stringify,
        parse: (value: string) => JSON.parse(value) as unknown,
        sanitizeRequestLog: STATUS_REQUEST_LOG_MASK,
        sanitizeResponseLog: RESPONSE_LOG_MASK,
        cookies: 'omit'
      }
      const response = await this.fetch(SECURE_SERVER_STATUS_URL, requestOptions)
      this.captureGatewayCookie(SECURE_SERVER_STATUS_URL, response)
      const body = response.body
      if (response.status < 200 || response.status >= 300 || body === null || typeof body !== 'object' || Array.isArray(body)) {
        console.info('Akbank secure-server status check failed; continuing with the ordinary login', {
          status: response.status,
          errorCode: getOptString(body, 'ErrorCode')
        })
        return undefined
      }
      return getOptString(body, 'secureServerType')
    } catch (error) {
      console.info('Akbank secure-server status check failed; continuing with the ordinary login', {
        reason: error instanceof Error || error instanceof ParseError ? error.message : String(error)
      })
      return undefined
    }
  }

  private bffHeaders (): Record<string, string> {
    return {
      Accept: 'application/json',
      'Accept-Language': 'tr-TR',
      'Content-Type': 'application/json; charset=UTF-8',
      'client-ip': '',
      tracestate: `akbankmobil=${randomHex(16)}`,
      traceparent: `00-${randomHex(32)}-${randomHex(16)}-01`,
      ...this.deviceHeaders()
    }
  }

  private deviceHeaders (): Record<string, string> {
    return {
      'User-Agent': OKHTTP_USER_AGENT,
      AppVersion: APP_VERSION,
      DeviceID: this.identity.clientUid,
      DeviceModel: this.identity.model,
      OS: 'Android',
      OSVersion: '15'
    }
  }

  private captureGatewayCookie (requestUrl: string, response: FetchResponse): void {
    const headers = response.headers as Record<string, string>
    const setCookie = headers['set-cookie']
    const cookie = setCookie === undefined ? undefined : splitCookiesString(setCookie).pop()
    if (cookie === undefined || !cookie.startsWith('NSC')) return
    const contentType = headers['content-type']
    if (contentType === undefined || contentType.trim() === '') return
    if (headers.savecookie === 'H') return
    this.gatewayCookies.set(new URL(requestUrl).host, cookie)
  }

  private gatewayCookieHeaders (requestUrl: string): Record<string, string> {
    const cookie = this.gatewayCookies.get(new URL(requestUrl).host)
    return cookie === undefined ? {} : { Cookie: cookie }
  }

  private getSessionId (): string {
    return this.tokenSessionId ?? this.preLoginSessionId
  }

  getTokenSessionId (): string {
    console.assert(isNonBlank(this.tokenSessionId), 'Akbank authorization response did not provide a session token')
    return this.tokenSessionId as string
  }
}

function parseResponse (value: string): unknown {
  const outer = JSON.parse(value) as unknown
  if (outer === null || typeof outer !== 'object' || Array.isArray(outer)) return outer
  const result = getOptString(outer, 'EntryPointJsonResult')
  if (result === undefined || result.trim() === '') return outer
  const inner = JSON.parse(result) as unknown
  console.assert(inner !== null && typeof inner === 'object' && !Array.isArray(inner), 'Akbank response content has an unexpected shape')
  return { ...(outer as Record<string, unknown>), ...(inner as Record<string, unknown>), EntryPointJsonResult: undefined }
}

function randomHex (length: number): string {
  return generateUUID().replace(/-/g, '').slice(0, length)
}

function sanitizeResponseBody (value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeResponseBody)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    key !== 'Code' && SENSITIVE_RESPONSE_KEYS.has(key.toLocaleLowerCase('en-US')) ? maskValue(item) : sanitizeResponseBody(item)
  ]))
}

function maskValue (value: unknown): string {
  if (typeof value === 'string') return `<string[${value.length}]>`
  if (Array.isArray(value)) return `<array[${value.length}]>`
  return '<value>'
}

function storedRegistrationRejection (body: unknown): StoredSessionRejectionContext | null {
  if (getOptBoolean(body, 'IsProhibited') === true) return { reason: 'prohibited' }
  if (getOptString(body, 'ErrorCode') === 'ccClientKeyWS') return { reason: 'ccClientKeyWS' }
  return null
}

function hasErrorCode (errorCode?: string): boolean {
  return errorCode !== undefined && errorCode !== ''
}

function isNonBlank (value?: string): boolean {
  return value !== undefined && value.trim() !== ''
}
