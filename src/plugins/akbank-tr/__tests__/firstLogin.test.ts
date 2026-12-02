import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { AkbankApi } from '../api'
import { AkbankFetchApi } from '../fetchApi'
import { AuthSession, DeviceIdentity, Preferences } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
// The app sends the secure-server check from its BFF client (sd0/a.java; jc0/b.java, method m(); app 4.72.0).
const SECURE_SERVER_STATUS = 'https://apimobile.akbank.com.tr/splash/v4/secureserversessionless/status/active'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }

// Local state of a registered device; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}
const preferences: Preferences = { login: '10000000146', password: '123456' }

// Observed reply to Mobile/MobileDirektAuthentication/DirektAuthentication1: production log 238361 (build 47,
// 2026-11-27), and the same reply in 233430 (build 45, 2026-11-24) and 216215 (build 44, 2026-11-14), where the log
// masked the code as a string of nine characters. EntryPointJsonResult was masked in the logs too (the plugin of
// build 44 read no SMS-state field from it); '{}' stands in for it here.
const bankMessage = 'Eksik veya hatalı bilgi girdiğini fark ettik. Kontrol edip tekrar deneyebilirsin. '
const observedBlocker = {
  status: 200,
  body: {
    EntryPointJsonResult: '{}',
    MessageList: [{ Type: 0, Code: 'COR-94458', Message: bankMessage }],
    DialogBoxes: [{
      Type: 'Blocker',
      Layout: 'Warning',
      Title: 'Uyarı',
      Message: bankMessage,
      WaitForAction: false,
      Buttons: [{ Text: 'Tamam', EventType: 'None', EventAction: null, EventParameters: null, NextLine: false }]
    }]
  }
}

// Replies written for the SMS verification tests from the app's models (AuthBaseResponse.kt,
// MbbAuthResponse.kt, VerifySmsOtpResponse.kt, app 4.72.0). No successful reply to the first login or
// to the SMS verification has ever been observed; the values are invented and hold no customer data.
const smsState = { isSmsSend: true, customerNo: '9876543', tokenSessionID: 'written-otp-session' }
// The reply to the SMS verification carries the customer number again, as mbb.
const registration = {
  mbb: '9876543',
  deviceClientID: 'written-device-id',
  code: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionID: 'written-authorized-session'
}
// An 11-digit login goes out as tckn and any other as mbb, in the plugin and in the app.
const citizenLogin: Preferences = { login: '10000000146', password: '123456' }
const customerLogin: Preferences = { login: '1234567', password: '123456' }

// Replies written for the secure-server check from the app's models (CheckSecureServiceResponse.kt,
// SecureServerInitModel.kt, app 4.72.0). No reply to this request has ever been observed. secureServerType takes
// one of the four values that the app itself enumerates; codevoSignedConfig is a written string. The default, an
// empty object, invents no bank data: it reads as no type, and the ordinary login follows.
let statusReply: { status?: number, body?: unknown, throws?: Error } = { status: 200, body: {} }

// The plugin reads the result from EntryPointJsonResult as a JSON string (parseResponse in fetchApi.ts).
function bankReply (result: Record<string, unknown>): Record<string, string> {
  return { EntryPointJsonResult: JSON.stringify(result) }
}

interface SentRequest {
  url: string
  method?: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

function sentRequests (url: string): SentRequest[] {
  return fetchMock.calls(url).map(([requestUrl, options]) => {
    if (options === undefined) throw new Error(`Expected options in a request to ${url}`)
    const body = JSON.parse(String(options.body)) as Record<string, unknown>
    return { url: requestUrl, method: options.method, headers: options.headers as Record<string, string>, body }
  })
}

function sentRequest (index: number): SentRequest & { input: Record<string, unknown> } {
  const request = sentRequests(ENTRY_POINT)[index]
  if (request === undefined) throw new Error(`Expected request ${index} to the entry point`)
  return { ...request, input: JSON.parse(String(request.body.input)) as Record<string, unknown> }
}

function sentStatusRequest (): SentRequest {
  const requests = sentRequests(SECURE_SERVER_STATUS)
  expect(requests).toHaveLength(1)
  return requests[0]
}

// The status check writes its own request and response logs before those of the entry point.
function loggedEntries (debug: jest.SpyInstance, label: string, url: string): Array<Record<string, unknown>> {
  return debug.mock.calls
    .filter(([entry, data]) => entry === label && (data as { url?: string } | undefined)?.url === url)
    .map(([, data]) => data as Record<string, unknown>)
}

function getLog (debug: jest.SpyInstance, label: string, url: string): Record<string, unknown> {
  const entry = loggedEntries(debug, label, url)[0]
  if (entry === undefined) throw new Error(`Expected ${label} log for ${url}`)
  return entry
}

function loggedBodies (debug: jest.SpyInstance, label: string, url: string): Array<Record<string, unknown>> {
  return loggedEntries(debug, label, url).map(entry => entry.body as Record<string, unknown>)
}

// Safety net: armed before every test, so a request without a stub is answered locally and never
// leaves the machine (fetch-mock 5.x replaces global.fetch until restore()).
// The status request is answered with statusReply in every test; a test changes it before the plugin runs.
beforeEach(() => {
  fetchMock.catch(SAFETY_NET)
  // Every first login writes the status of the secure-server check; a test that reads that line spies on it again.
  jest.spyOn(console, 'info').mockImplementation(() => {})
  statusReply = { status: 200, body: {} }
  fetchMock.mock(SECURE_SERVER_STATUS, () => statusReply, { method: 'POST' })
  global.ZenMoney = { locale: 'tr', device: { manufacturer: 'Google', model: 'Pixel 8' } } as unknown as typeof ZenMoney
})

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

describe('Akbank session id in requests', () => {
  it('sends a generated session id in the header and the body of a request without a stored session', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankFetchApi({ identity }).request('Mobile/Probe', {})
    const { headers, body, input } = sentRequest(0)
    const sessionId = headers['X-Akbank-Session-Id']
    expect(sessionId).toMatch(/^[0-9A-F]{8}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{12}$/)
    expect(sessionId).toHaveLength(36)
    expect(body.tokenSessionId).toBe(sessionId)
    expect(input.tokenSessionId).toBe(sessionId)
    expect(body.language).toBe('tr-TR')
    expect(headers['User-Agent']).toBe('okhttp/4.12.0')
  })

  // [model] Invariant: a stored bank token takes the place of the generated session id.
  it('[model] uses the stored token instead of a generated session id', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankFetchApi({ identity, session }).request('Mobile/Probe', {})
    const { headers, body } = sentRequest(0)
    expect(headers['X-Akbank-Session-Id']).toBe('stored-session-token')
    expect(body.tokenSessionId).toBe('stored-session-token')
  })

  // Invariant: a token sent by the bank replaces the generated session id for later requests.
  // The reply is written for the test; no successful reply has ever been observed.
  it('replaces the generated session id with the token returned by the bank', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: { tokenSessionID: 'bank-issued-token' } }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/First', {})
    await api.request('Mobile/Second', {})
    expect(sentRequest(0).headers['X-Akbank-Session-Id']).toMatch(/^[0-9A-F]{8}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{12}$/)
    expect(sentRequest(1).headers['X-Akbank-Session-Id']).toBe('bank-issued-token')
    expect(sentRequest(1).body.tokenSessionId).toBe('bank-issued-token')
    expect(api.getTokenSessionId()).toBe('bank-issued-token')
  })
})

describe('Akbank reply error state', () => {
  // The code and its text were recorded on 2026-11-27 in the reply to one request to DirektLogin1 that carried
  // synthetic values; IsError, IsProhibited and DialogBoxes of that reply were not recorded. The test places the pair
  // on a request it was never observed on. That a code alone marks a failed reply is read from the app
  // (MVCObserverStrategy.t, g0.java:117-120; StringUtils.a, pd7/i.java), not from an observed reply.
  const recordedRefusal = {
    EntryPointJsonResult: '{}',
    ErrorCode: 'ccClientKeyWS',
    ErrorMessage: 'Aktivasyonunuz iptal edilmiştir. Lütfen yeniden aktivasyon yapınız.'
  }

  it('rejects a reply that carries an error code without IsError and without a dialog', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: recordedRefusal }, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})

    const error: unknown = await new AkbankFetchApi({ identity }).request('Mobile/Probe', {}).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain('Akbank returned an unexpected API error')
    expect((error as Error).message).toContain("path: 'Mobile/Probe'")
    expect((error as Error).message).toContain("errorCode: 'ccClientKeyWS'")
    expect((error as Error).message).toContain("errorMessage: 'Aktivasyonunuz iptal edilmiştir. Lütfen yeniden aktivasyon yapınız.'")
    expect(loggedBodies(debug, 'response', ENTRY_POINT)).toMatchObject([{
      ErrorCode: 'ccClientKeyWS',
      ErrorMessage: 'Aktivasyonunuz iptal edilmiştir. Lütfen yeniden aktivasyon yapınız.'
    }])
  })

  // An empty code is no error in the app's check (str.length() > 0); no accepted reply was ever observed.
  it('passes a reply whose error code is empty', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: { EntryPointJsonResult: '{}', ErrorCode: '' } }, { method: 'POST' })

    const body = await new AkbankFetchApi({ identity }).request('Mobile/Probe', {})

    expect(body).toEqual({ EntryPointJsonResult: undefined, ErrorCode: '' })
  })
})

describe('Akbank first login request', () => {
  it('sends the first login with an Android WebView user agent', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankApi({ identity }).beginColdAuth(preferences).catch(() => {})
    expect(sentRequest(0).body.userAgent).toBe('Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36')
    expect(sentRequest(0).body.isNativeFlag).toBe('true')
    expect(sentRequest(0).input.isNativeFlag).toBe('true')
  })

  it('sends the first login with the device fields of the official app', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankApi({ identity }).beginColdAuth(preferences).catch(() => {})
    expect(sentRequest(0).body).toEqual({
      deviceTimestamp: expect.stringMatching(/^\d+$/),
      igsEnc: expect.stringMatching(/^[A-Za-z0-9+/=]+$/),
      isScreenMirroring: false,
      secureServerFingerprint: null,
      CallbackFunctionId: null,
      confirmationType: null,
      coordinates: null,
      isBusy: false,
      isNativeFlag: 'true',
      language: 'tr-TR',
      NextTransactionUrl: 'Mobile/MobileDirektAuthentication/DirektAuthentication1',
      tokenSessionId: expect.stringMatching(/^[0-9A-F]{8}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{12}$/),
      tckn: '10000000146',
      mbb: null,
      PushNotificationToken: null,
      isNfc: false,
      navigationParameters: null,
      captchaEnc: null,
      phoneNumber: null,
      countryCallingCodeId: null,
      kullAdiEnc: null,
      clientUID: '0011223344556677',
      deviceOs: expect.stringMatching(/^ANDROID 15\|V4\.72\.0\|GOOGLE Pixel 8\|TR\|[0-9A-F]{24}\|Pixel 8$/),
      isCracked: '0',
      userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36',
      channelType: 'TCKN',
      deviceType: 'SMARTPHONE',
      carrier: '',
      imei: '0011223344556677',
      connectionType: 'WIFI',
      deviceOsType: 'Android',
      deviceVersion: '4.72.0',
      softOtpFlag: 'True',
      channelKey: null,
      hardOtpFlag: true,
      androidUID: '0011223344556677',
      singleFactorStatus: null,
      singleFactorLoginType: null,
      decreaseTime: false,
      flowId: null,
      authorizationId: null,
      input: expect.stringMatching(/^{"deviceTimestamp":/)
    })
  })

  it('keeps the observed COR-94458 blocker an ordinary reportable error', async () => {
    fetchMock.once(ENTRY_POINT, observedBlocker, { method: 'POST' })
    const error: unknown = await new AkbankApi({ identity }).beginColdAuth(preferences).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain("messageCodes: [ 'COR-94458' ]")
  })
})

describe('Akbank SMS verification request', () => {
  it('sends the customer number of the first login reply with the SMS code after an 11-digit login', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(smsState) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(registration) }, { method: 'POST' })
    const api = new AkbankApi({ identity })
    await api.verifySmsOtp(await api.beginColdAuth(citizenLogin), '654321')
    const { body, input } = sentRequest(1)
    expect(body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication2')
    expect(body.mbb).toBe('9876543')
    expect(input.mbb).toBe('9876543')
    expect(body.isNativeFlag).toBe('true')
  })

  // The app reads customerNo into a string field; a JSON number arrives there as its digits.
  // Whether the bank sends the number as a string or as a number is unknown; the number is written.
  it('sends a numeric customer number as digits', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply({ ...smsState, customerNo: 9876543 }) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(registration) }, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    const api = new AkbankApi({ identity })
    await api.verifySmsOtp(await api.beginColdAuth(citizenLogin), '654321')
    expect(sentRequest(1).body.mbb).toBe('9876543')
    expect(loggedBodies(debug, 'response', ENTRY_POINT)[0].customerNo).toBe('<value>')
  })

  it('sends the typed customer number when the reply has none after a customer-number login', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply({ isSmsSend: true, tokenSessionID: 'written-otp-session' }) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(registration) }, { method: 'POST' })
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})
    const api = new AkbankApi({ identity })
    await api.verifySmsOtp(await api.beginColdAuth(customerLogin), '654321')
    expect(sentRequest(1).body.mbb).toBe('1234567')
    expect(info.mock.calls).toEqual([
      ['Akbank secure-server status', { secureServerType: undefined }],
      ['Akbank first login response has no customer number', { loginType: 'MBB' }]
    ])
  })

  it('sends no mbb when the reply has no customer number after an 11-digit login', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply({ isSmsSend: true, tokenSessionID: 'written-otp-session' }) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(registration) }, { method: 'POST' })
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})
    const api = new AkbankApi({ identity })
    await api.verifySmsOtp(await api.beginColdAuth(citizenLogin), '654321')
    expect(sentRequest(1).body.mbb).toBe(null)
    expect(info.mock.calls).toEqual([
      ['Akbank secure-server status', { secureServerType: undefined }],
      ['Akbank first login response has no customer number', { loginType: 'TCKN' }]
    ])
  })

  it('carries no device field that the official app leaves null', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(smsState) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(registration) }, { method: 'POST' })
    const api = new AkbankApi({ identity })
    await api.verifySmsOtp(await api.beginColdAuth(citizenLogin), '654321')
    const { input } = sentRequest(1)
    const filled = Object.entries(input).filter(([, value]) => value !== null).map(([key]) => key).sort()
    expect(filled).toEqual([
      'NextTransactionUrl', 'clientUID', 'deviceTimestamp', 'employeeVersionFlag', 'hceActiveDemo', 'isBusy',
      'isMCADummyRequest', 'isNativeFlag', 'isScreenMirroring', 'language', 'mbb', 'otpEnc', 'tokenSessionId'
    ].sort())
  })
})

describe('Akbank secure-server status check', () => {
  it('stops before the first login when the bank names the secure-server login', async () => {
    statusReply = { status: 200, body: { secureServerType: 'Seal' } }
    const error: unknown = await new AkbankApi({ identity }).beginColdAuth(preferences).catch((e: unknown) => e)
    expect(fetchMock.calls(SECURE_SERVER_STATUS)).toHaveLength(1)
    expect(fetchMock.calls(ENTRY_POINT)).toHaveLength(0)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain('Akbank requires its secure-server login for this customer')
    expect((error as Error).message).toContain("secureServerType: 'Seal'")
  })

  it('also stops for SealOctopus', async () => {
    statusReply = { status: 200, body: { secureServerType: 'SealOctopus' } }
    const error: unknown = await new AkbankApi({ identity }).beginColdAuth(preferences).catch((e: unknown) => e)
    expect(fetchMock.calls(SECURE_SERVER_STATUS)).toHaveLength(1)
    expect(fetchMock.calls(ENTRY_POINT)).toHaveLength(0)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain("secureServerType: 'SealOctopus'")
  })

  it('continues with the ordinary login for the other types', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    // The empty reply fails later, at the SMS state; the request is what is inspected here.
    statusReply = { status: 200, body: { secureServerType: 'None' } }
    await new AkbankApi({ identity }).beginColdAuth(preferences).catch(() => {})
    statusReply = { status: 200, body: { secureServerType: 'Octopus' } }
    await new AkbankApi({ identity }).beginColdAuth(preferences).catch(() => {})
    expect(fetchMock.calls(SECURE_SERVER_STATUS)).toHaveLength(2)
    expect(sentRequest(0).body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
    expect(sentRequest(1).body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
  })

  // [model] Invariant: a status check that cannot be read never prevents the ordinary login, and each such
  // failure is written to the log with its cause. The three failures are a status code, a transport failure and a
  // reply that is not JSON (a gateway's page, written: no reply to this request has ever been observed); the
  // entry-point replies are the written SMS state and the observed blocker.
  it('[model] continues with the ordinary login when the status check cannot be read', async () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    statusReply = { status: 500, body: {} }
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(smsState) }, { method: 'POST' })
    const firstFactor = await new AkbankApi({ identity }).beginColdAuth(citizenLogin)
    expect(firstFactor.customerNo).toBe('9876543')
    statusReply = { throws: new TypeError('Failed to fetch') }
    fetchMock.once(ENTRY_POINT, observedBlocker, { method: 'POST' })
    await expect(new AkbankApi({ identity }).beginColdAuth(citizenLogin)).rejects.toThrow(/COR-94458/)
    statusReply = { status: 502, body: '<html><body><h1>502 Bad Gateway</h1></body></html>' }
    fetchMock.once(ENTRY_POINT, bankReply(smsState), { method: 'POST' })
    const firstFactorAfterUnparsedReply = await new AkbankApi({ identity }).beginColdAuth(citizenLogin)
    expect(firstFactorAfterUnparsedReply.customerNo).toBe('9876543')
    expect(sentRequest(0).body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
    expect(sentRequest(1).body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
    expect(sentRequest(2).body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
    expect(info.mock.calls).toEqual([
      ['Akbank secure-server status check failed; continuing with the ordinary login', { status: 500, errorCode: undefined }],
      ['Akbank secure-server status', { secureServerType: undefined }],
      ['Akbank secure-server status check failed; continuing with the ordinary login', { reason: 'Failed to fetch' }],
      ['Akbank secure-server status', { secureServerType: undefined }],
      ['Akbank secure-server status check failed; continuing with the ordinary login', {
        reason: expect.stringMatching(/^Could not parse response\. SyntaxError: /)
      }],
      ['Akbank secure-server status', { secureServerType: undefined }]
    ])
  })
})

describe('Akbank secure-server status request', () => {
  // The whole request of the app (np7/a.java, method V(); ra0/d.java; qd0/c.java; headers from zb7/a.java,
  // wb7/ElasticInterceptor.java and wb7/i.java; app 4.72.0). platform and isBusy are the defaults of the request
  // classes, not nulls. Neither the request nor its reply was ever observed on the network; {} only lets the
  // request resolve.
  it('sends the status request the way the app does', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankApi({ identity }).beginColdAuth(preferences).catch(() => {})
    expect(sentStatusRequest()).toEqual({
      url: SECURE_SERVER_STATUS,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'tr-TR',
        'Content-Type': 'application/json; charset=UTF-8',
        'User-Agent': 'okhttp/4.12.0',
        'client-ip': '',
        tracestate: expect.stringMatching(/^akbankmobil=[0-9a-f]{16}$/),
        traceparent: expect.stringMatching(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/),
        AppVersion: '4.72.0',
        DeviceID: '0011223344556677',
        DeviceModel: 'Pixel 8',
        OS: 'Android',
        OSVersion: '15'
      },
      body: {
        appVersion: '4.72.0',
        customerId: '10000000146',
        userIdType: 'TCKN',
        firmUserId: null,
        deviceId: '0011223344556677',
        pilotEncId: '',
        language: 'tr-TR',
        deviceOs: expect.stringMatching(/^ANDROID 15\|V4\.72\.0\|GOOGLE Pixel 8\|TR\|[0-9A-F]{24}\|Pixel 8$/),
        platform: 'ANDROID',
        feature: null,
        confirmationType: null,
        isBusy: false,
        ivnId: null,
        otpId: null,
        signature: null,
        transactionInfo: null,
        transactionVerificationId: null,
        deviceTimestamp: expect.stringMatching(/^\d+$/),
        igsEnc: null,
        isScreenMirroring: false,
        secureServerFingerprint: null
      }
    })
  })

  it('sends MBB as the user type for a customer number', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankApi({ identity }).beginColdAuth(customerLogin).catch(() => {})
    const { body } = sentStatusRequest()
    expect(body.customerId).toBe('1234567')
    expect(body.userIdType).toBe('MBB')
  })
})

describe('Akbank network log sanitization', () => {
  it('masks the session id and credentials of the first login request and keeps bank diagnostics visible', async () => {
    statusReply = { status: 200, body: { secureServerType: 'None' } }
    fetchMock.once(ENTRY_POINT, observedBlocker, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    await expect(new AkbankApi({ identity }).beginColdAuth(preferences)).rejects.toThrow(/COR-94458/)
    const request = getLog(debug, 'request', ENTRY_POINT)
    const headers = request.headers as Record<string, string>
    const body = request.body as Record<string, unknown>
    expect(headers['X-Akbank-Session-Id']).toBe('<string[36]>')
    expect(headers.DeviceID).toBe('<string[16]>')
    expect(headers.crystalKyberEncryptionKey).toBe('<string[64]>')
    expect(headers.login_header).toBe('""')
    expect(body.tokenSessionId).toBe('<string[36]>')
    expect(body.igsEnc).toBe('<string[16]>')
    expect(body.tckn).toBe('<string[11]>')
    expect(body.deviceOs).toMatch(/^<string\[\d+\]>$/)
    expect(body.input).toMatch(/^<string\[\d+\]>$/)
    expect(body.language).toBe('tr-TR')
    expect(body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
    expect(body.userAgent).toBe(sentRequest(0).body.userAgent)
    const response = getLog(debug, 'response', ENTRY_POINT) as unknown as { body: { MessageList: Array<{ Code: string, Message: string }>, DialogBoxes: Array<{ Type: string }> } }
    expect(response.body.MessageList[0].Code).toBe('COR-94458')
    expect(response.body.MessageList[0].Message).toBe(bankMessage)
    expect(response.body.DialogBoxes[0].Type).toBe('Blocker')
  })

  it('masks the personal fields of the first login reply and the customer number in the SMS verification', async () => {
    // The personal members of AuthBaseResponse.kt (app 4.72.0): the date of birth, the welcome name and its initials,
    // and the pilot id. No reply carrying them has ever been observed; the values are written.
    const personalFields = {
      dogTar: 'written-birth-date',
      welcomeNameAppeal: 'written-appeal',
      welcomeNameInitials: 'written-initials',
      pilotEncId: 'written-pilot-id'
    }
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply({ ...smsState, ...personalFields }) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply(registration) }, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    const api = new AkbankApi({ identity })
    await api.verifySmsOtp(await api.beginColdAuth(citizenLogin), '654321')
    const [firstLoginReply, registrationReply] = loggedBodies(debug, 'response', ENTRY_POINT)
    expect(firstLoginReply.customerNo).toBe('<string[7]>')
    expect(firstLoginReply.dogTar).toBe('<string[18]>')
    expect(firstLoginReply.welcomeNameAppeal).toBe('<string[14]>')
    expect(firstLoginReply.welcomeNameInitials).toBe('<string[16]>')
    expect(firstLoginReply.pilotEncId).toBe('<string[16]>')
    expect(firstLoginReply.isSmsSend).toBe(true)
    expect(loggedBodies(debug, 'request', ENTRY_POINT)[1].mbb).toBe('<string[7]>')
    expect(registrationReply.mbb).toBe('<string[7]>')
  })

  it('masks the customer number and the signed config of the status request and reply', async () => {
    statusReply = { status: 200, body: { secureServerType: 'None', codevoSignedConfig: 'written-signed-config' } }
    fetchMock.once(ENTRY_POINT, observedBlocker, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    await expect(new AkbankApi({ identity }).beginColdAuth(preferences)).rejects.toThrow(/COR-94458/)
    const request = getLog(debug, 'request', SECURE_SERVER_STATUS)
    const headers = request.headers as Record<string, string>
    const body = request.body as Record<string, unknown>
    expect(headers.DeviceID).toBe('<string[16]>')
    expect(body.customerId).toBe('<string[11]>')
    expect(body.deviceId).toBe('<string[16]>')
    expect(body.deviceOs).toMatch(/^<string\[\d+\]>$/)
    expect(body.pilotEncId).toBe('<string[0]>')
    expect(body.appVersion).toBe('4.72.0')
    expect(body.userIdType).toBe('TCKN')
    expect(body.language).toBe('tr-TR')
    const response = getLog(debug, 'response', SECURE_SERVER_STATUS) as unknown as { body: { secureServerType: string, codevoSignedConfig: string } }
    expect(response.body.secureServerType).toBe('None')
    expect(response.body.codevoSignedConfig).toBe('<string[21]>')
  })
})
