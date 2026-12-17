import fetchMock from 'fetch-mock'
import { InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError, ZPAPIError } from '../../../../errors'

// The password login's WebAssembly polyfill and argon2 are ES modules Jest cannot load; the one-time code login uses neither.
jest.mock('../../../../polyfills/webAssembly', () => ({}))
jest.mock('argon2-browser', () => ({}))
jest.mock('../../../../common/ui', () => ({ ui: { readLine: jest.fn(async () => '123456') } }))
const { ui } = jest.requireMock<typeof import('../../../../common/ui')>('../../../../common/ui')
const { authenticateAndFetchAccounts } = jest.requireActual<typeof import('../../api')>('../../api')

const SERVICES = 'https://rol.raiffeisenbank.rs/Retail/Protected/Services/'
const AUTHORIZATION_TYPES = `${SERVICES}RetailLoginService.svc/GetAuthorizationTypesForLogin`
const OTP_LOGIN = `${SERVICES}RetailLoginService.svc/LoginOTPFont`
const ACCOUNTS = `${SERVICES}DataService.svc/GetAllAccountBalance`

// Responses observed on 2026-12-13 against rol.raiffeisenbank.rs (raiffeisen-rs browser harness and the bank's web client).
// GetAuthorizationTypesForLogin and the rejected-code and rejected-session bodies are complete.
const authorizationTypes = { MTKRO: 'AUTH_1', CERT: 'SERT', KORIMELOZ: 'KORIMELOZ', MTK: 'MTK', PARTIJALIB: 'PARTIJALIB', NFIPush: 'NFIPush' }
const otpRejected = { ErrorCode: 'Err_96024', Message: 'Nije pronađen korisnik sa unetim podacima. (Err_96024)' }
// Answer to a data request without a valid session.
const sessionRejected = { Message: 'Authentication failed.', StackTrace: null, ExceptionType: 'System.InvalidOperationException' }
// Answer to GetAllAccountBalance sent without session cookies (direct request on 2026-12-17). The body is complete;
// the headers are reduced to Location. The ZenMoney app followed this redirect for saved cookies until its redirect limit.
const loginRedirect = {
  status: 302,
  headers: { Location: '/Retail/home/login?r=%2fRetail%2fProtected%2fServices%2fDataService.svc%2fGetAllAccountBalance' },
  body: '<html><head><title>Object moved</title></head><body>\r\n<h2>Object moved to <a href="/Retail/home/login?r=%2fRetail%2fProtected%2fServices%2fDataService.svc%2fGetAllAccountBalance">here</a>.</h2>\r\n</body></html>\r\n'
}
// The successful LoginOTPFont body is reduced to the login outcome fields and a few profile fields kept for the
// sanitization case; profile values, the ticket and the cookie value are replaced with public-safe placeholders.
const otpAccepted = {
  Username: 'login1234',
  PinMustBeChanged: false,
  ForceSecondLogin: false,
  LoginError: {},
  FailedAttempts: 0,
  TempBlockPeriodInMinutes: 0,
  Ticket: 'written-ticket',
  FirstName: 'Petar',
  LastName: 'Petrović',
  SocialIdentityNumber: '0101990710000',
  RequestToken: '0123456789abcdef0123456789abcdef',
  Email: null
}
const otpAcceptedReply = { status: 200, body: otpAccepted, headers: { 'set-cookie': 'rzbret_HolosToken=written-holos-token; path=/' } }
// GetAllAccountBalance returned two accounts; reduced to one account number, which is all authentication needs.
const accounts = [{ AccountNumber: '265000000000000001' }]

const otpPreferences = { login: 'login1234', loginMethod: 'otp' }
const saved = { cookie: 'rzbret_HolosToken=saved-holos-token' }

type Call = [string, RequestInit | undefined]

// fetch-mock 5 returns { matched, unmatched } from calls().
function requests (): Array<{ url: string, cookie: string | null, body: unknown }> {
  return (fetchMock.calls() as unknown as { matched: Call[] }).matched.map(([url, options]) => {
    const headers = (options?.headers ?? {}) as Record<string, string>
    const cookie = Object.entries(headers).find(([name]) => name.toLowerCase() === 'cookie')?.[1] ?? null
    return { url, cookie, body: typeof options?.body === 'string' ? JSON.parse(options.body) : null }
  })
}

describe('authenticateAndFetchAccounts', () => {
  afterEach(() => {
    fetchMock.restore()
    jest.clearAllMocks()
  })

  it('reuses saved session cookies without a new login, also in the background', async () => {
    fetchMock.once(ACCOUNTS, { status: 200, body: accounts }, { method: 'POST' })
    const onAuth = jest.fn()

    const result = await authenticateAndFetchAccounts(otpPreferences, saved, true, onAuth)

    expect(result).toEqual({ auth: saved, accounts })
    expect(requests()).toEqual([{ url: ACCOUNTS, cookie: saved.cookie, body: null }])
    expect(onAuth).not.toHaveBeenCalled()
    expect(ui.readLine).not.toHaveBeenCalled()
  })

  it.each([
    ['with HTTP 401', { status: 401, body: sessionRejected }],
    ['with a redirect to the login page', loginRedirect]
  ])('logs in with a one-time code after the bank rejects the saved session %s', async (_, rejection) => {
    fetchMock.once(ACCOUNTS, rejection, { method: 'POST' })
    fetchMock.once(AUTHORIZATION_TYPES, { status: 200, body: authorizationTypes }, { method: 'POST' })
    fetchMock.once(OTP_LOGIN, otpAcceptedReply, { method: 'POST' })
    fetchMock.once(ACCOUNTS, { status: 200, body: accounts }, { method: 'POST' })
    const onAuth = jest.fn()

    const result = await authenticateAndFetchAccounts(otpPreferences, saved, false, onAuth)

    // The saved session check must not follow the login page redirect.
    expect((fetchMock.calls() as unknown as { matched: Call[] }).matched[0][1]).toMatchObject({ redirect: 'manual' })
    const auth = { cookie: 'rzbret_HolosToken=written-holos-token' }
    expect(result).toEqual({ auth, accounts })
    expect(ui.readLine).toHaveBeenCalledWith('Enter the one-time code generated in the Moja mBanka app', { inputType: 'number' })
    expect(requests()).toEqual([
      { url: ACCOUNTS, cookie: saved.cookie, body: null },
      { url: AUTHORIZATION_TYPES, cookie: null, body: {} },
      { url: OTP_LOGIN, cookie: null, body: { username: 'login1234', password: '123456', appType: 'AUTH_1', sessionID: 1 } },
      { url: ACCOUNTS, cookie: auth.cookie, body: null }
    ])
    expect(onAuth.mock.calls).toEqual([[auth]])
  })

  it('[model] saves the new session before loading accounts and keeps a later failure unchanged', async () => {
    // Invariant: a confirmed login is handed to the entrypoint for persistence before any further request can fail.
    const failure = new TypeError('Network request failed')
    fetchMock.once(AUTHORIZATION_TYPES, { status: 200, body: authorizationTypes }, { method: 'POST' })
    fetchMock.once(OTP_LOGIN, otpAcceptedReply, { method: 'POST' })
    fetchMock.once(ACCOUNTS, { throws: failure }, { method: 'POST' })
    const onAuth = jest.fn()

    const error = await authenticateAndFetchAccounts(otpPreferences, undefined, false, onAuth).catch((e: unknown) => e)

    expect(error).toBe(failure)
    expect(onAuth.mock.calls).toEqual([[{ cookie: 'rzbret_HolosToken=written-holos-token' }]])
  })

  it('stops in the background after the saved session is rejected, before asking for a code or logging in', async () => {
    fetchMock.once(ACCOUNTS, { status: 401, body: sessionRejected }, { method: 'POST' })

    await expect(authenticateAndFetchAccounts(otpPreferences, saved, true, jest.fn())).rejects.toBeInstanceOf(UserInteractionError)

    expect(requests().map(({ url }) => url)).toEqual([ACCOUNTS])
    expect(ui.readLine).not.toHaveBeenCalled()
  })

  it('reports a rejected code (Err_96024) as an incorrect one-time code', async () => {
    fetchMock.once(AUTHORIZATION_TYPES, { status: 200, body: authorizationTypes }, { method: 'POST' })
    fetchMock.once(OTP_LOGIN, { status: 400, body: otpRejected }, { method: 'POST' })
    const onAuth = jest.fn()

    const error = await authenticateAndFetchAccounts(otpPreferences, undefined, false, onAuth).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(InvalidOtpCodeError)
    expect((error as Error).message).toBe('Incorrect or expired one-time code. Generate a new code in the Moja mBanka app and try again. If the error repeats, check the login in the connection settings.')
    expect(requests().map(({ url }) => url)).toEqual([AUTHORIZATION_TYPES, OTP_LOGIN])
    expect(onAuth).not.toHaveBeenCalled()
  })

  it('[model] does not send the login when no code is entered', async () => {
    // Invariant: an empty or cancelled prompt never reaches the bank and is reported as a missing code.
    fetchMock.once(AUTHORIZATION_TYPES, { status: 200, body: authorizationTypes }, { method: 'POST' })
    jest.mocked(ui.readLine).mockResolvedValueOnce(null)

    await expect(authenticateAndFetchAccounts(otpPreferences, undefined, false, jest.fn())).rejects.toBeInstanceOf(InvalidOtpCodeError)

    expect(requests().map(({ url }) => url)).toEqual([AUTHORIZATION_TYPES])
  })

  it('[model] propagates an unknown failure of the saved session check without starting a new login', async () => {
    // Invariant: only the recognized session rejection falls back to a login; other failures stay visible.
    const failure = new TypeError('Network request failed')
    fetchMock.once(ACCOUNTS, { throws: failure }, { method: 'POST' })

    const error = await authenticateAndFetchAccounts(otpPreferences, saved, false, jest.fn()).catch((e: unknown) => e)

    expect(error).toBe(failure)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(requests().map(({ url }) => url)).toEqual([ACCOUNTS])
    expect(ui.readLine).not.toHaveBeenCalled()
  })

  it('[model] asks to fix the settings instead of logging in without a password or with an unknown method', async () => {
    // Invariant: connections created before the login method setting existed keep the password login.
    await expect(authenticateAndFetchAccounts({ login: 'login1234' }, undefined, false, jest.fn())).rejects.toBeInstanceOf(InvalidPreferencesError)
    await expect(authenticateAndFetchAccounts({ login: 'login1234', loginMethod: 'sms', password: 'secret' }, undefined, false, jest.fn())).rejects.toBeInstanceOf(InvalidPreferencesError)

    expect(requests()).toEqual([])
  })

  it('masks the login, the code and the customer profile in login logs', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(AUTHORIZATION_TYPES, { status: 200, body: authorizationTypes }, { method: 'POST' })
    fetchMock.once(OTP_LOGIN, otpAcceptedReply, { method: 'POST' })
    fetchMock.once(ACCOUNTS, { status: 200, body: accounts }, { method: 'POST' })

    await authenticateAndFetchAccounts(otpPreferences, undefined, false, jest.fn())

    const logged = (label: string): Record<string, unknown> => debug.mock.calls
      .find(([entry, data]) => entry === label && (data as { url?: string } | undefined)?.url === OTP_LOGIN)?.[1] as Record<string, unknown>
    expect(logged('request').body).toEqual({ username: '<string[9]>', password: '<string[6]>', appType: 'AUTH_1', sessionID: 1 })
    expect((logged('response').headers as Record<string, unknown>)['set-cookie']).toBe('<string[45]>')
    expect(logged('response').body).toEqual({
      Username: '<string[9]>',
      PinMustBeChanged: false,
      ForceSecondLogin: false,
      LoginError: {},
      FailedAttempts: 0,
      TempBlockPeriodInMinutes: 0,
      Ticket: '<string[14]>',
      FirstName: '<string[5]>',
      LastName: '<string[8]>',
      SocialIdentityNumber: '<string[13]>',
      RequestToken: '<string[32]>',
      Email: '<value>'
    })
  })
})
