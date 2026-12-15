import { InvalidOtpCodeError, UserInteractionError } from '../../../errors'
import { Auth } from '../models'

jest.mock('../fetchApi', () => ({
  ...jest.requireActual('../fetchApi'),
  fetchUpApi: jest.fn(),
  fetchSsoApi: jest.fn(),
  openRedirect: jest.fn(),
  registerCustomerNames: jest.fn()
}))
jest.mock('../../../common/ui', () => ({ ui: { readLine: jest.fn() } }))
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { ui }: typeof import('../../../common/ui') = jest.requireMock('../../../common/ui')
const { fetchTransactions, login }: typeof import('../api') = jest.requireActual('../api')

afterEach(() => { jest.resetAllMocks() })

// Responses observed on 2026-12-13 (see fixtures/provenance.md), reduced to the fields that decide the flow; secrets,
// the OAuth state and authorization codes are model values.
const entryUrl = 'https://sso.up.by/oauth?client_id=remote_banking_individuals&response_type=code&state=Ab1Cd2&authentication=online_otp&redirect_uri=https://up.by/api/access/oauth2/callback'
const callbackUrl = 'https://up.by/api/access/oauth2/callback?code=Xy9Zw8&state=Ab1Cd2&cfids='
const sessionExpired = { status: 200, body: { redirectUri: entryUrl } }
const knownDevice = { status: 200, body: { clientName: 'UP Online', using2FA: false, usingPIN: true, correctUser: true, smsCodeValidity: 60, userBlockingTime: 3, geoRequired: true } }
const unknownDevice = { status: 200, body: { clientName: 'UP Online', using2FA: false, usingPIN: false, correctUser: false, smsCodeValidity: 60, userBlockingTime: 3, geoRequired: true } }
const rejectedPin = { status: 400, body: { message: 'ПИН-ключ введен неверно\n Количество оставшихся попыток: 4', attemptCount: 4, using2FA: false, newUser: false, valid: false } }
const callbackRedirect = { status: 302, location: 'https://up.by/home?token=new-jwt' }
const pinHash = 'a'.repeat(64)
const storedAuth: Auth = { sessionId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', userUuid: 'device-uuid', pinHash, using2FA: true }
const preferences = { login: 'client-login', password: 'fixture-password' }

function upPaths (): Array<[string, string | undefined]> {
  return jest.mocked(fetchApi.fetchUpApi).mock.calls.map(([path, options]) => [path, options.sessionId])
}

describe('login', () => {
  it('uses the token of the live up.by session', async () => {
    jest.mocked(fetchApi.fetchUpApi).mockResolvedValueOnce({ status: 200, body: { accessToken: 'live-jwt' } })
    const persist = jest.fn()

    const connection = await login(preferences, storedAuth, persist, true)

    expect({ token: connection.accessToken, auth: connection.auth, persisted: persist.mock.calls, sso: jest.mocked(fetchApi.fetchSsoApi).mock.calls })
      .toEqual({ token: 'live-jwt', auth: storedAuth, persisted: [], sso: [] })
  })

  // The SSO lets the device log in with its PIN without an SMS code, so an expired session is renewed in background.
  it('logs in with the device PIN in background after the session has expired', async () => {
    jest.mocked(fetchApi.fetchUpApi)
      .mockResolvedValueOnce(sessionExpired)
      .mockResolvedValueOnce({ status: 200, body: { accessToken: 'new-jwt' } })
    jest.mocked(fetchApi.fetchSsoApi)
      .mockResolvedValueOnce(knownDevice)
      .mockResolvedValueOnce({ status: 200, body: { userUuid: 'device-uuid', redirectUri: callbackUrl, using2FA: false, newUser: false, valid: true } })
    jest.mocked(fetchApi.openRedirect)
      .mockResolvedValueOnce({ status: 302, location: 'http://sso.up.by/authn/oauth?client_id=remote_banking_individuals' })
      .mockResolvedValueOnce(callbackRedirect)
    const persist = jest.fn()

    const connection = await login(preferences, storedAuth, persist, true)

    expect({
      token: connection.accessToken,
      sso: jest.mocked(fetchApi.fetchSsoApi).mock.calls,
      redirects: jest.mocked(fetchApi.openRedirect).mock.calls,
      up: upPaths(),
      persisted: persist.mock.calls
    }).toEqual({
      token: 'new-jwt',
      sso: [
        ['/auth/login/params', 'POST', { clientId: 'remote_banking_individuals', redirectUri: 'https://up.by/api/access/oauth2/callback', userUuid: 'device-uuid', state: 'Ab1Cd2' }],
        ['/auth/login', 'POST', { valueType: 'PIN', value: pinHash }]
      ],
      redirects: [[entryUrl], [callbackUrl]],
      up: [['/access/v2/login', storedAuth.sessionId], ['/access/v2/login', storedAuth.sessionId]],
      persisted: []
    })
  })

  // A password login sends an SMS code to a customer with two-factor authentication.
  it('forgets a rejected device PIN and stops before the password login in background', async () => {
    jest.mocked(fetchApi.fetchUpApi).mockResolvedValueOnce(sessionExpired)
    jest.mocked(fetchApi.fetchSsoApi).mockResolvedValueOnce(knownDevice).mockResolvedValueOnce(rejectedPin)
    jest.mocked(fetchApi.openRedirect).mockResolvedValueOnce({ status: 302, location: null })
    const persist = jest.fn()

    await expect(login(preferences, storedAuth, persist, true)).rejects.toBeInstanceOf(UserInteractionError)

    expect({ sso: jest.mocked(fetchApi.fetchSsoApi).mock.calls.map(([path, , body]) => [path, body]), persisted: persist.mock.calls }).toEqual({
      sso: [
        ['/auth/login/params', { clientId: 'remote_banking_individuals', redirectUri: 'https://up.by/api/access/oauth2/callback', userUuid: 'device-uuid', state: 'Ab1Cd2' }],
        ['/auth/login', { valueType: 'PIN', value: pinHash }]
      ],
      persisted: [[{ ...storedAuth, pinHash: null }]]
    })
  })

  // First login of 2026-12-13: the password login asked for an SMS code (using2FA), the SMS code answer had no
  // redirect, and the SSO completed the login after a PIN was created for the device.
  it('logs in with the password and SMS code and creates the device PIN', async () => {
    jest.mocked(fetchApi.fetchUpApi)
      .mockResolvedValueOnce(sessionExpired)
      .mockResolvedValueOnce({ status: 200, body: { accessToken: 'new-jwt' } })
    jest.mocked(fetchApi.fetchSsoApi)
      .mockResolvedValueOnce(unknownDevice)
      .mockResolvedValueOnce({ status: 200, body: { userUuid: 'device-uuid', phone: '+37529***0000', using2FA: true, newUser: false, userDocRenewStatus: 0, userDocRenewDateTo: null, valid: true } })
      .mockResolvedValueOnce({ status: 200, body: { userUuid: 'device-uuid', using2FA: false, newUser: false, userDocRenewStatus: null, userDocRenewDateTo: null, valid: true } })
      .mockResolvedValueOnce({ status: 200, body: { userUuid: 'device-uuid', redirectUri: callbackUrl, using2FA: false, newUser: false, userDocRenewStatus: null, userDocRenewDateTo: null, valid: true } })
    jest.mocked(fetchApi.openRedirect).mockResolvedValueOnce({ status: 302, location: null }).mockResolvedValueOnce(callbackRedirect)
    jest.mocked(ui.readLine).mockResolvedValueOnce(' 123456 ')
    const persist = jest.fn()

    const connection = await login(preferences, undefined, persist, false)

    const sessionId = persist.mock.calls[0][0].sessionId
    const createdPin = jest.mocked(fetchApi.fetchSsoApi).mock.calls[3][2] as { value: string }
    expect(sessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(createdPin.value).toMatch(/^[0-9a-f]{64}$/)
    expect({
      token: connection.accessToken,
      sso: jest.mocked(fetchApi.fetchSsoApi).mock.calls,
      prompts: jest.mocked(ui.readLine).mock.calls,
      persisted: persist.mock.calls
    }).toEqual({
      token: 'new-jwt',
      sso: [
        ['/auth/login/params', 'POST', { clientId: 'remote_banking_individuals', redirectUri: 'https://up.by/api/access/oauth2/callback', state: 'Ab1Cd2' }],
        ['/auth/login', 'POST', { valueType: 'PASSWORD', value: 'fixture-password', userName: 'client-login' }],
        ['/auth/sms-code', 'POST', { smsCode: 123456 }],
        ['/pin', 'PUT', { valueType: 'PIN', value: createdPin.value, userName: 'client-login' }]
      ],
      prompts: [['Введите код из SMS, отправленного Банком БелВЭБ', { inputType: 'number' }]],
      persisted: [
        [{ sessionId, userUuid: null, pinHash: null, using2FA: null }],
        [{ sessionId, userUuid: 'device-uuid', pinHash: null, using2FA: true }],
        [{ sessionId, userUuid: 'device-uuid', pinHash: createdPin.value, using2FA: true }]
      ]
    })
  })
})

describe('SMS code input', () => {
  // [model] A cancelled, timed out or blank prompt is a missing required OTP; the SMS step is not sent.
  it('reports a missing SMS code as an OTP error', async () => {
    jest.mocked(fetchApi.fetchUpApi).mockResolvedValueOnce(sessionExpired)
    jest.mocked(fetchApi.fetchSsoApi)
      .mockResolvedValueOnce(unknownDevice)
      .mockResolvedValueOnce({ status: 200, body: { userUuid: 'device-uuid', phone: '+37529***0000', using2FA: true, newUser: false, userDocRenewStatus: 0, userDocRenewDateTo: null, valid: true } })
    jest.mocked(fetchApi.openRedirect).mockResolvedValueOnce({ status: 302, location: null })
    jest.mocked(ui.readLine).mockResolvedValueOnce(null)

    await expect(login(preferences, storedAuth, jest.fn(), false)).rejects.toBeInstanceOf(InvalidOtpCodeError)

    expect(jest.mocked(fetchApi.fetchSsoApi).mock.calls.map(([path]) => path)).toEqual(['/auth/login/params', '/auth/login'])
  })
})

describe('fetchTransactions', () => {
  const now = new Date('2026-12-13T20:00:00+03:00')
  const page = (pageOffset: number, totalObject: number, history: unknown[]): unknown => ({ filter: {}, history, pagination: [{ pageOffset, pageSize: 100, totalObject }] })

  // The longest accepted period is 365 days; pages follow `pageOffset + pageSize < totalObject`.
  it('loads every page of each period of at most 365 days', async () => {
    jest.mocked(fetchApi.fetchUpApi)
      .mockResolvedValueOnce({ status: 200, body: page(0, 101, Array(100).fill({ id: 1 })) })
      .mockResolvedValueOnce({ status: 200, body: page(100, 101, [{ id: 2 }]) })
      .mockResolvedValueOnce({ status: 200, body: page(0, 0, []) })
    const connection = { auth: storedAuth, accessToken: 'live-jwt', persistAuth: jest.fn(), sessionRenewals: 0 }

    const records = await fetchTransactions(connection, { iban: 'BY89BELB3014100AB10030226000' }, new Date('2025-01-01T00:00:00+03:00'), undefined, now)

    expect({ count: records.length, last: records[100], requests: jest.mocked(fetchApi.fetchUpApi).mock.calls.map(([path, options]) => [path, options.body]) }).toEqual({
      count: 101,
      last: { id: 2 },
      requests: [
        ['/history/operations-history', { filters: { dateFrom: '2025-12-14T00:00:00.000+03:00', dateTo: '2026-12-13T23:59:59.999+03:00', account: 'BY89BELB3014100AB10030226000' }, pagination: [{ pageOffset: 0, pageSize: 100 }] }],
        ['/history/operations-history', { filters: { dateFrom: '2025-12-14T00:00:00.000+03:00', dateTo: '2026-12-13T23:59:59.999+03:00', account: 'BY89BELB3014100AB10030226000' }, pagination: [{ pageOffset: 100, pageSize: 100 }] }],
        ['/history/operations-history', { filters: { dateFrom: '2025-01-01T00:00:00.000+03:00', dateTo: '2025-12-13T23:59:59.999+03:00', account: 'BY89BELB3014100AB10030226000' }, pagination: [{ pageOffset: 0, pageSize: 100 }] }]
      ]
    })
  })

  // Observed twice on 2026-12-13: after one 519 OPERATION_TERMINATED every history request of that session failed the
  // same way, while the same request succeeded in a new session.
  it('repeats a history request in a new session after OPERATION_TERMINATED', async () => {
    const terminated = { status: 519, body: { status: 'RESULT_FAILED', code: 'OPERATION_TERMINATED', message: 'Что-то пошло не так, попробуйте обновить страницу или зайти позже', timestamp: 1797193754764 } }
    jest.mocked(fetchApi.fetchUpApi)
      .mockResolvedValueOnce(terminated)
      .mockResolvedValueOnce(sessionExpired)
      .mockResolvedValueOnce({ status: 200, body: { accessToken: 'renewed-jwt' } })
      .mockResolvedValueOnce({ status: 200, body: page(0, 1, [{ id: 1 }]) })
    jest.mocked(fetchApi.fetchSsoApi)
      .mockResolvedValueOnce(knownDevice)
      .mockResolvedValueOnce({ status: 200, body: { userUuid: 'device-uuid', redirectUri: callbackUrl, using2FA: false, newUser: false, valid: true } })
    jest.mocked(fetchApi.openRedirect).mockResolvedValueOnce({ status: 302, location: null }).mockResolvedValueOnce(callbackRedirect)
    const persistAuth = jest.fn()
    const connection = { auth: storedAuth, accessToken: 'live-jwt', persistAuth, sessionRenewals: 0 }

    const records = await fetchTransactions(connection, { iban: 'BY89BELB3014100AB10030226000' }, new Date('2026-12-01T00:00:00+03:00'), undefined, now)

    const newSessionId = connection.auth.sessionId
    expect(newSessionId).not.toBe(storedAuth.sessionId)
    expect({
      records,
      up: jest.mocked(fetchApi.fetchUpApi).mock.calls.map(([path, options]) => [path, options.sessionId, options.accessToken]),
      persisted: persistAuth.mock.calls
    }).toEqual({
      records: [{ id: 1 }],
      up: [
        ['/history/operations-history', storedAuth.sessionId, 'live-jwt'],
        ['/access/v2/login', newSessionId, undefined],
        ['/access/v2/login', newSessionId, undefined],
        ['/history/operations-history', newSessionId, 'renewed-jwt']
      ],
      persisted: [[{ ...storedAuth, sessionId: newSessionId }]]
    })
  })

  // The token lives 20 minutes; after it expires the API answers 401 with an empty body and
  // `/api/access/v2/login` issues a new token for the same session.
  it('takes a new token of the same session after 401', async () => {
    jest.mocked(fetchApi.fetchUpApi)
      .mockResolvedValueOnce({ status: 401, body: undefined })
      .mockResolvedValueOnce({ status: 200, body: { accessToken: 'next-jwt' } })
      .mockResolvedValueOnce({ status: 200, body: page(0, 0, []) })
    const connection = { auth: storedAuth, accessToken: 'expired-jwt', persistAuth: jest.fn(), sessionRenewals: 0 }

    await fetchTransactions(connection, { iban: 'BY89BELB3014100AB10030226000' }, new Date('2026-12-01T00:00:00+03:00'), undefined, now)

    expect(jest.mocked(fetchApi.fetchUpApi).mock.calls.map(([path, options]) => [path, options.accessToken])).toEqual([
      ['/history/operations-history', 'expired-jwt'],
      ['/access/v2/login', undefined],
      ['/history/operations-history', 'next-jwt']
    ])
  })
})
