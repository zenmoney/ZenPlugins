import fetchMock from 'fetch-mock'
import { UserInteractionError, ZPAPIError } from '../../../errors'
import { AkbankApi } from '../api'
import { scrape } from '../index'
import { AuthSession, DeviceIdentity, Preferences, StoredSessionRejectedError } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
const SECURE_SERVER_STATUS = 'https://apimobile.akbank.com.tr/splash/v4/secureserversessionless/status/active'
const HOT_LOGIN = 'Mobile/MobileDirektLogin/DirektLogin1'
const FIRST_LOGIN = 'Mobile/MobileDirektAuthentication/DirektAuthentication1'
const SMS_VERIFICATION = 'Mobile/MobileDirektAuthentication/DirektAuthentication2'
const ACCOUNTS = 'Mobile/MobileAllAccounts/MobileAllAccounts3'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }
const preferences: Preferences = { login: '10000000146', password: '123456' }

// Local state of a registered device; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}

// The bank's refusal of DirektLogin1 for a device it does not know, as it was recorded on 2026-11-27: ErrorCode
// ccClientKeyWS and this text, from one unintended request with synthetic values. Whether the reply also carried
// IsError or a blocking dialog was not recorded.
const activationCancelled = {
  EntryPointJsonResult: '{}',
  ErrorCode: 'ccClientKeyWS',
  ErrorMessage: 'Aktivasyonunuz iptal edilmiştir. Lütfen yeniden aktivasyon yapınız.'
}

// The blocking reply the bank sent to the first login in production (logs 216215, 233430 and 238361), used here
// for the stored-device login, whose replies were never observed. It says nothing about the registration.
const otherBlocker = {
  EntryPointJsonResult: '{}',
  MessageList: [{ Type: 0, Code: 'COR-94458', Message: 'Eksik veya hatalı bilgi girdiğini fark ettik. Kontrol edip tekrar deneyebilirsin. ' }],
  DialogBoxes: [{
    Type: 'Blocker',
    Layout: 'Warning',
    Title: 'Uyarı',
    Message: 'Eksik veya hatalı bilgi girdiğini fark ettik. Kontrol edip tekrar deneyebilirsin. ',
    WaitForAction: false,
    Buttons: [{ Text: 'Tamam', EventType: 'None', EventAction: null, EventParameters: null, NextLine: false }]
  }]
}

// Replies written for the first login and its SMS verification from the app's models (AuthBaseResponse.kt,
// VerifySmsOtpResponse.kt, app 4.72.0). No successful reply to either has ever been observed; the values are
// invented and hold no customer data.
const smsState = { isSmsSend: true, customerNo: '9876543', tokenSessionID: 'written-otp-session' }
const registration = {
  mbb: '9876543',
  deviceClientID: 'written-device-id',
  code: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionID: 'written-authorized-session'
}
// The session the first login stores from that registration; local state, not bank data.
const newSession: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'written-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'written-authorized-session'
}

// A reply written for an accepted DirektLogin1 from the app's model (LoginMBBResponse.kt: deviceClientID, code and
// the session token). No accepted reply has ever been observed; the bank rotates the key here, as the request's
// changeKey asks it to.
const rotatedKey = '8899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF'
const acceptedLogin = { deviceClientID: 'rotated-device-id', code: rotatedKey, tokenSessionID: 'rotated-session-token' }

// The plugin reads the result from EntryPointJsonResult as a JSON string (parseResponse in fetchApi.ts).
function bankReply (result: Record<string, unknown>): Record<string, string> {
  return { EntryPointJsonResult: JSON.stringify(result) }
}

function requestTo (path: string): (url: string, options?: { body?: unknown }) => boolean {
  return (url, options) => {
    if (url !== ENTRY_POINT || options?.body === undefined) return false
    return (JSON.parse(String(options.body)) as { NextTransactionUrl: string }).NextTransactionUrl === path
  }
}

function sentRequests (): Array<Record<string, unknown>> {
  const { matched } = fetchMock.calls() as unknown as { matched: Array<[string, { body?: unknown } | undefined]> }
  return matched
    .filter(([url]) => url === ENTRY_POINT)
    .map(([, options]) => {
      if (options?.body === undefined) throw new Error('Expected a body in a request to the entry point')
      return JSON.parse(String(options.body)) as Record<string, unknown>
    })
}

function sentPaths (): string[] {
  return sentRequests().map(request => String(request.NextTransactionUrl))
}

// The stored state of the connection, as the application keeps it, with the calls that change it.
let stored: Record<string, unknown>
const zenMoney = {
  getData: jest.fn((key: string) => stored[key]),
  setData: jest.fn((key: string, value: unknown) => { stored[key] = value }),
  saveData: jest.fn(),
  readLine: jest.fn(),
  isAccountSkipped: jest.fn(() => false)
}

async function run (isInBackground: boolean): ReturnType<typeof scrape> {
  return await scrape({ preferences, fromDate: new Date('2026-08-01T00:00:00.000Z'), isFirstRun: false, isInBackground })
}

// Safety net: armed before every test, so a request without a stub is answered locally and never leaves the
// machine (fetch-mock 5.x replaces global.fetch until restore()).
beforeEach(() => {
  jest.clearAllMocks()
  fetchMock.catch(SAFETY_NET)
  fetchMock.mock(SECURE_SERVER_STATUS, () => ({ status: 200, body: {} }), { method: 'POST' })
  stored = { authSession: session }
  global.ZenMoney = {
    locale: 'tr',
    ...zenMoney,
    device: { manufacturer: 'Google', model: 'Pixel 8' }
  } as unknown as typeof ZenMoney
})

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

describe('Akbank stored-device login', () => {
  it('starts the first login again when the bank refuses the stored device registration', async () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})
    zenMoney.readLine.mockResolvedValue('654321')
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: activationCancelled }, { method: 'POST' })
    fetchMock.once(requestTo(FIRST_LOGIN), { status: 200, body: bankReply(smsState) }, { method: 'POST' })
    fetchMock.once(requestTo(SMS_VERIFICATION), { status: 200, body: bankReply(registration) }, { method: 'POST' })
    fetchMock.once(requestTo(ACCOUNTS), SAFETY_NET, { method: 'POST' })

    const error: unknown = await run(false).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain('Unexpected Akbank HTTP response')
    expect(sentPaths()).toEqual([HOT_LOGIN, FIRST_LOGIN, SMS_VERIFICATION, ACCOUNTS])
    const firstLogin = sentRequests()[1]
    expect(firstLogin.tckn).toBe('10000000146')
    expect(firstLogin.clientUID).toBe(sentRequests()[0].clientUID)
    expect(zenMoney.readLine).toHaveBeenCalledTimes(1)
    expect(zenMoney.setData.mock.calls.slice(0, 3)).toEqual([
      ['authSession', null],
      ['authSession', newSession],
      ['deviceIdentity', identity]
    ])
    expect(stored.authSession).toEqual(newSession)
    expect(zenMoney.saveData).toHaveBeenCalled()
    expect(info.mock.calls).toEqual([
      ['Stored Akbank device registration was rejected; starting cold authorization', { reason: 'ccClientKeyWS' }],
      ['Akbank secure-server status', { secureServerType: undefined }]
    ])
  })

  // The prohibited reply is written from the app's reading of IsProhibited (LoginViewModel.java:1056-1083); no such
  // reply has ever been observed.
  it('recognizes a prohibited reply to the stored-device login', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: { EntryPointJsonResult: '{}', IsProhibited: true, DialogBoxes: [{ Type: 'Blocker' }] } }, { method: 'POST' })

    const error: unknown = await new AkbankApi({ identity, session }).hotLogin('123456').catch((e: unknown) => e)

    expect((error as Error).message).toBe('Akbank rejected the stored device registration')
    expect(error).toBeInstanceOf(StoredSessionRejectedError)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as StoredSessionRejectedError).context).toEqual({ reason: 'prohibited' })
  })

  it('continues an accepted stored-device login without a first login', async () => {
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: bankReply(acceptedLogin) }, { method: 'POST' })
    fetchMock.once(requestTo(ACCOUNTS), SAFETY_NET, { method: 'POST' })

    const error: unknown = await run(false).catch((e: unknown) => e)

    expect((error as Error).message).toContain('Unexpected Akbank HTTP response')
    expect(sentPaths()).toEqual([HOT_LOGIN, ACCOUNTS])
    expect(zenMoney.readLine).not.toHaveBeenCalled()
    expect(zenMoney.setData.mock.calls[0]).toEqual([
      'authSession', { ...session, deviceClientId: 'rotated-device-id', tripleDesKey: rotatedKey, tokenSessionId: 'rotated-session-token' }
    ])
  })

  it('sends the stored-device login with the device fields of the official app', async () => {
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: bankReply(acceptedLogin) }, { method: 'POST' })

    await new AkbankApi({ identity, session }).hotLogin('123456')

    expect(sentPaths()).toEqual([HOT_LOGIN])
    expect(sentRequests()[0]).toEqual({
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
      NextTransactionUrl: HOT_LOGIN,
      tokenSessionId: 'stored-session-token',
      clientDeviceID: 'registered-device-id',
      changeKey: true,
      smartPhoneDeviceClientID: null,
      hceActiveDemo: false,
      clientDeviceIDWithTimeStamp: expect.stringMatching(/^[A-Za-z0-9+/=]+$/),
      faceRecognitionFlag: false,
      hasFaceData: false,
      employeeVersionFlag: false,
      isNfc: false,
      navigationParameters: null,
      captchaEnc: null,
      phoneNumber: null,
      countryCallingCodeId: null,
      kullAdiEnc: null,
      clientUID: '0011223344556677',
      deviceOs: expect.stringMatching(/^ANDROID 15\|V4\.72\.0\|GOOGLE Pixel 8\|TR\|[0-9A-F]{24}\|Pixel 8$/),
      isCracked: '0',
      userAgent: null,
      channelType: 'MBB',
      deviceType: 'SMARTPHONE',
      carrier: '',
      imei: '0011223344556677',
      connectionType: 'WIFI',
      deviceOsType: 'Android',
      deviceVersion: '4.72.0',
      softOtpFlag: null,
      channelKey: 'MBL-RTL-SMR-MBB',
      hardOtpFlag: false,
      androidUID: null,
      singleFactorStatus: null,
      singleFactorLoginType: null,
      decreaseTime: false,
      flowId: null,
      authorizationId: null,
      input: expect.stringMatching(/^{"deviceTimestamp":/)
    })
  })

  it('keeps another refusal of the stored-device login an ordinary error and keeps the stored session', async () => {
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: otherBlocker }, { method: 'POST' })

    const error: unknown = await run(false).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain("messageCodes: [ 'COR-94458' ]")
    expect(sentPaths()).toEqual([HOT_LOGIN])
    expect(zenMoney.readLine).not.toHaveBeenCalled()
    expect(zenMoney.setData).not.toHaveBeenCalled()
    expect(stored.authSession).toBe(session)
  })

  it('keeps a refusal of the stored-device login that carries only another code an ordinary error and keeps the stored session', async () => {
    // TKN is a code the app's dispatch names (g0.java:88); no reply carrying it was observed, so no text is written.
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: { EntryPointJsonResult: '{}', ErrorCode: 'TKN' } }, { method: 'POST' })

    const error: unknown = await run(false).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error).not.toBeInstanceOf(StoredSessionRejectedError)
    expect((error as Error).message).toContain("errorCode: 'TKN'")
    expect(sentPaths()).toEqual([HOT_LOGIN])
    expect(zenMoney.readLine).not.toHaveBeenCalled()
    expect(zenMoney.setData).not.toHaveBeenCalled()
    expect(stored.authSession).toBe(session)
  })

  it('propagates a transport failure of the stored-device login unchanged', async () => {
    const transportError = new TypeError('Failed to fetch')
    fetchMock.once(requestTo(HOT_LOGIN), { throws: transportError }, { method: 'POST' })

    await expect(run(false)).rejects.toBe(transportError)
    expect(sentPaths()).toEqual([HOT_LOGIN])
    expect(zenMoney.readLine).not.toHaveBeenCalled()
    expect(zenMoney.setData).not.toHaveBeenCalled()
    expect(stored.authSession).toBe(session)
  })

  it('stops a background run before the first login and drops the rejected session', async () => {
    jest.spyOn(console, 'info').mockImplementation(() => {})
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: activationCancelled }, { method: 'POST' })

    const error: unknown = await run(true).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(UserInteractionError)
    expect(sentPaths()).toEqual([HOT_LOGIN])
    expect(fetchMock.calls(SECURE_SERVER_STATUS)).toHaveLength(0)
    expect(zenMoney.readLine).not.toHaveBeenCalled()
    expect(zenMoney.setData.mock.calls).toEqual([['authSession', null]])
    expect(zenMoney.saveData).toHaveBeenCalledTimes(1)
    expect(stored.authSession).toBeNull()
  })
})
