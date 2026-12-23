import { convertHeadersToPlainObject } from '../../../common/network/logging'
import { InvalidLoginOrPasswordError, ZPAPIError } from '../../../errors'

jest.mock('../fetchApi', () => {
  const actual: typeof import('../fetchApi') = jest.requireActual('../fetchApi')
  return {
    SessionRejectedError: actual.SessionRejectedError,
    fetchLogin: jest.fn(),
    fetchBalance: jest.fn(),
    fetchPaymentTypes: jest.fn(),
    fetchPaymentVariants: jest.fn(),
    fetchPaymentHistoryPage: jest.fn(),
    fetchChargingSessionsPage: jest.fn()
  }
})
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { fetchWalletHistory, login, parseSavedAuth, withSession }: typeof import('../api') = jest.requireActual('../api')

function response (status: number, body: unknown): Awaited<ReturnType<typeof fetchApi.fetchLogin>> {
  return { ok: status >= 200 && status < 300, status, statusText: '', url: 'https://apigateway.malankabn.by/auth/login', headers: convertHeadersToPlainObject({}), body }
}

// Login error codes and messages follow the toasts of the Malanka web client; see fixtures/provenance.md.
describe('login', () => {
  const preferences = { login: 'user@example.com', password: 'fixture-password' }

  afterEach(() => jest.resetAllMocks())

  it('returns the token and user id of a successful login', async () => {
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue(response(200, { token: 'jwt', userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300' }))
    await expect(login(preferences)).resolves.toEqual({ token: 'jwt', userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300' })
    expect(jest.mocked(fetchApi.fetchLogin).mock.calls).toEqual([['user@example.com', 'fixture-password']])
  })

  it.each([
    ['an INVALID_PASSWORD error code', { errors: [{ code: 'INVALID_PASSWORD', message: 'Invalid username or password' }] }],
    ['an unregistered email', { message: 'User not found' }]
  ])('reports wrong credentials for %s', async (_case, body) => {
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue(response(401, body))
    await expect(login(preferences)).rejects.toBeInstanceOf(InvalidLoginOrPasswordError)
  })

  it('keeps an unrecognized login failure reportable', async () => {
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue(response(502, { error: 'Bad Gateway' }))
    const error = await login(preferences).catch(error => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error.message).toContain('Malanka login failed')
  })
})

// [model] Saved-token recovery: only HTTP 401 on a saved token starts a new login, and the
// new token is persisted before any further request.
describe('withSession', () => {
  const preferences = { login: 'user@example.com', password: 'fixture-password' }
  const saved = { token: 'saved-jwt', userId: 'user-1' }
  const fresh = { token: 'fresh-jwt', userId: 'user-1' }

  afterEach(() => jest.resetAllMocks())

  it('uses the saved token without logging in', async () => {
    const persist = jest.fn()
    const work = jest.fn(async (auth: typeof saved) => auth.token)
    await expect(withSession(preferences, saved, persist, work)).resolves.toBe('saved-jwt')
    expect(fetchApi.fetchLogin).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
  })

  it('logs in once, persists the new token and repeats the work after a 401 on the saved token', async () => {
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue(response(200, fresh))
    const log = jest.spyOn(console, 'log').mockImplementation(() => {})
    const events: string[] = []
    const persist = jest.fn(() => { events.push('persist') })
    const work = jest.fn(async (auth: typeof saved) => {
      events.push(`work ${auth.token}`)
      if (auth === saved) throw new fetchApi.SessionRejectedError()
      return auth.token
    })
    await expect(withSession(preferences, saved, persist, work)).resolves.toBe('fresh-jwt')
    expect(events).toEqual(['work saved-jwt', 'persist', 'work fresh-jwt'])
    expect(persist.mock.calls).toEqual([[fresh]])
    expect(log.mock.calls).toEqual([['Malanka rejected the saved token, logging in again']])
    log.mockRestore()
  })

  it('persists a new token even when the following work fails', async () => {
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue(response(200, fresh))
    const persist = jest.fn()
    const failure = new Error('history failed')
    await expect(withSession(preferences, undefined, persist, async () => { throw failure })).rejects.toBe(failure)
    expect(persist.mock.calls).toEqual([[fresh]])
  })

  it('propagates a 401 on a token that was just issued', async () => {
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue(response(200, fresh))
    const rejection = new fetchApi.SessionRejectedError()
    await expect(withSession(preferences, undefined, jest.fn(), async () => { throw rejection })).rejects.toBe(rejection)
    expect(fetchApi.fetchLogin).toHaveBeenCalledTimes(1)
  })

  it('does not log in again after another failure of the saved token', async () => {
    const failure = new Error('network down')
    await expect(withSession(preferences, saved, jest.fn(), async () => { throw failure })).rejects.toBe(failure)
    expect(fetchApi.fetchLogin).not.toHaveBeenCalled()
  })
})

describe('parseSavedAuth', () => {
  it('reads the saved token and ignores the login stored by earlier versions', () => {
    expect(parseSavedAuth({ token: 'jwt', userId: 'user-1', login: 'old@example.com' })).toEqual({ token: 'jwt', userId: 'user-1' })
  })

  it('treats incomplete state as absent', () => {
    expect(parseSavedAuth({ token: 'jwt' })).toBeUndefined()
    expect(parseSavedAuth(undefined)).toBeUndefined()
  })
})

// Page sizes, flags and counters of a real history of 147 payments; records are reduced to their ids.
describe('fetchWalletHistory', () => {
  const auth = { token: 'jwt', userId: 'user-1' }
  const fromDate = new Date('2024-01-01T00:00:00.000Z')
  const toDate = new Date('2026-12-23T08:58:50.467Z')
  const records = (count: number, prefix: string): Array<{ id: string }> => Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }))

  beforeEach(() => {
    jest.mocked(fetchApi.fetchPaymentTypes).mockResolvedValue({ 3: 'BALANCE_TOP_UP' })
    jest.mocked(fetchApi.fetchPaymentVariants).mockResolvedValue({ 1: 'BALANCE' })
    jest.mocked(fetchApi.fetchPaymentHistoryPage).mockResolvedValue({ content: [], last: true })
    jest.mocked(fetchApi.fetchChargingSessionsPage).mockResolvedValue([])
  })

  afterEach(() => jest.resetAllMocks())

  it('loads every page of the payment history', async () => {
    const [first, second] = [records(100, 'a'), records(47, 'b')]
    jest.mocked(fetchApi.fetchPaymentHistoryPage)
      .mockResolvedValueOnce({ content: first, last: false, totalElements: 131 })
      .mockResolvedValueOnce({ content: second, last: true, totalElements: 147 })
    await expect(fetchWalletHistory(auth, fromDate, toDate)).resolves.toEqual({
      payments: [...first, ...second],
      paymentTypes: { 3: 'BALANCE_TOP_UP' },
      paymentVariants: { 1: 'BALANCE' },
      chargingSessions: []
    })
    expect(jest.mocked(fetchApi.fetchPaymentHistoryPage).mock.calls).toEqual([
      ['jwt', 0, 100, fromDate, toDate],
      ['jwt', 1, 100, fromDate, toDate]
    ])
  })

  // [model] The server derives `last` from an undercounted total, so it cannot end a full page.
  it('requests the next page after a full page marked as the last one', async () => {
    const [first, second] = [records(100, 'a'), records(3, 'b')]
    jest.mocked(fetchApi.fetchPaymentHistoryPage)
      .mockResolvedValueOnce({ content: first, last: true })
      .mockResolvedValueOnce({ content: second, last: true })
    expect((await fetchWalletHistory(auth, fromDate, toDate)).payments).toEqual([...first, ...second])
  })

  // Without paging the server returned only the latest 100 sessions and older charges lost their details.
  it('loads charging sessions beyond the first 100', async () => {
    const [first, second] = [records(100, 'a'), records(21, 'b')]
    jest.mocked(fetchApi.fetchChargingSessionsPage).mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    expect((await fetchWalletHistory(auth, fromDate, toDate)).chargingSessions).toEqual([...first, ...second])
    // The server answers HTTP 400 to page 0: "page: must be greater than or equal to 1".
    expect(jest.mocked(fetchApi.fetchChargingSessionsPage).mock.calls).toEqual([
      ['jwt', 1, 100, fromDate, toDate],
      ['jwt', 2, 100, fromDate, toDate]
    ])
  })

  it('fails on a page without the last-page flag', async () => {
    jest.mocked(fetchApi.fetchPaymentHistoryPage).mockResolvedValue({ content: [] })
    await expect(fetchWalletHistory(auth, fromDate, toDate)).rejects.toThrow('cant get boolean at "last"')
  })
})
