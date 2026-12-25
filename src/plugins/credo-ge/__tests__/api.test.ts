import fetchMock, { MockResponseObject } from 'fetch-mock'
import { InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError, ZPAPIError } from '../../../errors'
import { login, registerWebDevice } from '../api'

const initiateUrl = 'https://mobileapp.mycredo.ge/api/Auth/Initiate'
const confirmUrl = 'https://mobileapp.mycredo.ge/api/Auth/confirm'
const graphqlUrl = 'https://mobileapp.mycredo.ge/graphql'
const preferences = { login: 'model-login', password: 'model-password' }

// Credo web login, 2026-12-24: only the fields used for login are included.
// All credentials, operation IDs and session values below are local test values.
const challenge = { status: 200, body: { state: 'Ok', data: { operationId: 'model-operation', requires2FA: true } } }
const profile = 'b06c38ae-3279-41b8-8ba2-e006ddcdd727'
const issuedAt = Date.parse('2026-12-24T12:00:00Z')
const expiresAt = issuedAt + 1800 * 1000
const payload = Buffer.from(JSON.stringify({ exp: expiresAt / 1000 })).toString('base64')
const auth = { accessToken: `header.${payload}.signature` }

// Credo web login and trusted sign-in, 2026-12-24: minimal confirmation, with replaced tokens and profile ID.
function confirmation (deviceHistoryId: string): MockResponseObject {
  return {
    status: 200,
    headers: { 'Set-Cookie': 'model-cookie=private' },
    body: { state: 'Ok', data: { operationData: { token: auth.accessToken, refreshToken: 'model-refresh', deviceHistoryId } } }
  }
}

describe('Credo login', () => {
  const readLine = jest.fn<Promise<string | null>, []>()
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(issuedAt)
    readLine.mockReset()
    Object.assign(global, { ZenMoney: { application: { platform: 'browser' }, readLine } })
  })
  afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

  // An unusable local session should reach login without swallowing transport failures.
  it.each([
    { accessToken: '' },
    {},
    { accessToken: 'header.bm90LWpzb24=.signature' }
  ])('starts login with unusable local state %j [model]', async saved => {
    const failure = new Error('model transport failure')
    fetchMock.post(initiateUrl, { throws: failure })

    await expect(login(preferences, saved)).rejects.toBe(failure)
    expect(fetchMock.lastOptions(initiateUrl)?.body).toContain(preferences.login)
  })

  // A working session takes precedence even if preferences have since changed.
  it('reuses the session in the background until the last millisecond before expiration [model]', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(expiresAt - 1)
    fetchMock.post(initiateUrl, challenge)

    await expect(login({ login: '', password: '' }, auth, true)).resolves.toEqual({ auth })
    expect(fetchMock.called()).toBe(false)
    expect(readLine).not.toHaveBeenCalled()
  })

  // Only a new login needs credentials. Local validation must precede any bank request.
  it('asks for missing credentials once the session expires [model]', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(expiresAt)
    fetchMock.post(initiateUrl, challenge)
    const failure: unknown = await login({ login: '', password: '' }, auth).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(InvalidPreferencesError)
    expect(failure).toHaveProperty('message', 'Enter your Credo login and password.')
    expect(fetchMock.called()).toBe(false)
  })

  // Invariant: the gateway answers 403 to requests without a User-Agent, so every login step must carry one.
  it('identifies the client in every login request', async () => {
    readLine.mockResolvedValue('model-otp')
    fetchMock.post(initiateUrl, challenge)
    fetchMock.post(graphqlUrl, { status: 200, body: { data: { operationSendChallenge: true } } })
    fetchMock.post(confirmUrl, () => {
      const request = JSON.parse(String(fetchMock.lastOptions(initiateUrl)?.body)) as { WebDevicePublicId: string }
      return confirmation(request.WebDevicePublicId)
    })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})

    const session = await login(preferences)
    const id = session.auth.webDeviceId
    expect(id).toEqual(expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/))
    expect(session.auth.accessToken).toBe(auth.accessToken)
    expect(fetchMock.lastOptions(initiateUrl)?.body).toContain(`"WebDevicePublicId":"${String(id)}"`)
    expect(fetchMock.lastOptions(initiateUrl)?.body).toContain('"deviceName":"ZenPlugins"')

    expect(readLine).toHaveBeenCalledWith('Enter OTP from Credo Bank SMS', { inputType: 'numberPassword' })
    for (const url of [initiateUrl, graphqlUrl, confirmUrl]) {
      expect(fetchMock.lastOptions(url)?.headers).toHaveProperty('User-Agent', 'ZenPlugins')
    }
    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).toContain('model-operation')
    expect(logs).not.toContain('model-otp')
    expect(logs).not.toContain(auth.accessToken)
    expect(logs).not.toContain('model-refresh')
    expect(logs).not.toContain('model-cookie')
    expect(logs).not.toContain(id)
  })

  // Live trusted WEB login, 2026-12-24: the bank issued a new token after confirmation with no SMS.
  it('renews an expired session in the background with the same trusted profile and current credentials', async () => {
    const previous = Buffer.from(JSON.stringify({ exp: issuedAt / 1000 })).toString('base64')
    const saved = { accessToken: `header.${previous}.signature`, webDeviceId: profile, registrationComplete: true, refreshToken: 'old-refresh' }
    fetchMock.post(initiateUrl, {
      status: 200,
      body: { state: 'Ok', data: { operationId: 'trusted-operation', requires2FA: false, requiresAuthentification: false } }
    })
    fetchMock.post(confirmUrl, confirmation(profile))

    await expect(login(preferences, saved, true)).resolves.toEqual({
      auth: { accessToken: auth.accessToken, refreshToken: 'model-refresh', webDeviceId: profile, registrationComplete: true }
    })
    expect(JSON.parse(String(fetchMock.lastOptions(initiateUrl)?.body))).toMatchObject({
      username: preferences.login, password: preferences.password, WebDevicePublicId: profile, refreshToken: null
    })
    expect(JSON.parse(String(fetchMock.lastOptions(confirmUrl)?.body))).toMatchObject({
      OperationId: 'trusted-operation', TwoFactorHandle: null
    })
    expect(fetchMock.called(graphqlUrl)).toBe(false)
    expect(readLine).not.toHaveBeenCalled()
  })

  // A different local profile must not be trusted on the strength of another profile's confirmation.
  it('rejects a mismatched legacy profile before saving credentials [model]', async () => {
    readLine.mockResolvedValue('model-otp')
    fetchMock.post(initiateUrl, challenge)
    fetchMock.post(graphqlUrl, { status: 200, body: { data: { operationSendChallenge: true } } })
    fetchMock.post(confirmUrl, confirmation(profile))
    const failure: unknown = await login(preferences, undefined, false, 'legacy-profile').catch((e: unknown) => e)
    expect(fetchMock.lastOptions(initiateUrl)?.body).toContain('"WebDevicePublicId":"legacy-profile"')
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
    expect(failure).toHaveProperty('message', expect.stringContaining('different web profile'))
  })

  // Invariant: a background run must not make the bank send an SMS.
  it('stops before requesting an SMS when the saved token expires exactly at startup', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(expiresAt)
    fetchMock.post(initiateUrl, challenge)

    const expired = { ...auth, webDeviceId: 'connection-profile', registrationComplete: true }
    await expect(login(preferences, expired, true, 'old-profile')).rejects.toBeInstanceOf(UserInteractionError)
    expect(fetchMock.lastOptions(initiateUrl)?.body).toContain(preferences.login)
    expect(fetchMock.lastOptions(initiateUrl)?.body).toContain('"WebDevicePublicId":"connection-profile"')
    expect(fetchMock.called(graphqlUrl)).toBe(false)
    expect(readLine).not.toHaveBeenCalled()
  })

  // Cancellation or a blank answer must never be treated as an OTP-free login.
  it.each([null, '  '])('stops before confirmation when the required code is absent (%p) [model]', async input => {
    readLine.mockResolvedValue(input)
    fetchMock.post(initiateUrl, challenge)
    fetchMock.post(graphqlUrl, { status: 200, body: { data: { operationSendChallenge: true } } })

    await expect(login(preferences)).rejects.toBeInstanceOf(InvalidOtpCodeError)
    expect(fetchMock.called(confirmUrl)).toBe(false)
  })

  // Credo registration on 2026-12-24: only this WEB entry and the required operation fields.
  // The actual profile ID, IP address, bearer token, operation ID and SMS code are replaced.
  it('requires a separate SMS for registration and verifies trust with the bank before recording success', async () => {
    const session = { auth: { ...auth, webDeviceId: profile } }
    readLine.mockResolvedValue('registration-otp')
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.getOnce('https://api.ipify.org/?format=json', { body: { ip: '192.0.2.1' } })
    for (const data of [
      { bindedDevices: [{ deviceId: profile, channel: 'WEB', isActive: false }] },
      { initiateAddBindedDevice: { operationId: 'trust-operation', status: 'PENDING', requires2FA: true, requiresAuthentification: false } },
      { operationSendChallenge: true },
      { operationConfirm: { status: 'APPROVED' } },
      { bindedDevices: [{ deviceId: profile, channel: 'WEB', isActive: true }] }
    ]) fetchMock.postOnce(graphqlUrl, { status: 200, body: { data } }, { overwriteRoutes: false })

    const registered = await registerWebDevice(session)
    expect(registered).toEqual({ ...session.auth, registrationComplete: true })
    expect(readLine).toHaveBeenCalledWith('Enter the Credo SMS code to trust this ZenPlugins connection', { inputType: 'numberPassword' })
    const requests = fetchMock.calls(graphqlUrl).map(([, options]) => JSON.parse(String(options?.body)) as unknown)
    expect(requests[1]).toMatchObject({ variables: { data: { deviceId: profile, name: 'ZenPlugins', userIP: '192.0.2.1' } } })
    expect(requests[2]).toMatchObject({ variables: { operationId: 'trust-operation' } })
    expect(requests[3]).toMatchObject({ variables: { operationId: 'trust-operation', twoFactorHandle: 'registration-otp' } })
    expect(requests[4]).toMatchObject({ query: expect.stringContaining('bindedDevices') })
    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).toContain('trust-operation')
    expect(logs).toContain('APPROVED')
    for (const value of ['registration-otp', auth.accessToken, profile, '192.0.2.1']) expect(logs).not.toContain(value)
  })

  // Active WEB profile read on 2026-12-24, projected to the matching record with its ID replaced.
  it('recognizes an already active profile without repeating registration', async () => {
    const session = { auth: { ...auth, webDeviceId: profile } }
    fetchMock.postOnce(graphqlUrl, { body: { data: { bindedDevices: [{ deviceId: profile, channel: 'WEB', isActive: true }] } } })
    await expect(registerWebDevice(session)).resolves.toEqual({ ...session.auth, registrationComplete: true })
    expect(fetchMock.calls(graphqlUrl)).toHaveLength(1)
    expect(readLine).not.toHaveBeenCalled()
  })

  // Neither session reuse nor a previous registration should trigger a new request to trust a device.
  it('leaves legacy sessions and completed registrations alone [model]', async () => {
    fetchMock.post(graphqlUrl, { throws: new Error('unexpected device request') })
    await registerWebDevice({ auth })
    await registerWebDevice({ auth: { ...auth, webDeviceId: profile, registrationComplete: true } })
    expect(fetchMock.called()).toBe(false)
  })
})
