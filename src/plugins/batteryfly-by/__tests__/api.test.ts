jest.mock('../oauth', () => ({
  ...jest.requireActual('../oauth'),
  authorize: jest.fn(),
  refreshAuth: jest.fn()
}))
jest.mock('../fetchApi', () => ({
  ...jest.requireActual('../fetchApi'),
  fetchAccountHistoryPage: jest.fn(),
  fetchChargingSessionsPage: jest.fn(),
  fetchPaymentMethods: jest.fn()
}))
const oauth: typeof import('../oauth') = jest.requireMock('../oauth')
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { fetchPayments, withAuth }: typeof import('../api') = jest.requireActual('../api')

// [model] Token lifecycle: an expired access token is refreshed, a refresh token rejected with
// invalid_grant leads to the interactive login, and every new token is persisted before any work.
describe('withAuth', () => {
  const now = (): number => 1774000000000
  const fresh = { accessToken: 'saved-access', refreshToken: 'saved-refresh', expiresAt: 1774000600000, userId: 'user-1' }
  const expired = { ...fresh, expiresAt: 1773999000000 }
  const refreshed = { accessToken: 'new-access', refreshToken: 'new-refresh', expiresAt: 1774000300000, userId: 'user-1' }
  const authorized = { accessToken: 'login-access', refreshToken: 'login-refresh', expiresAt: 1774000300000, userId: 'user-1' }

  beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}))
  afterEach(() => {
    jest.resetAllMocks()
    jest.restoreAllMocks()
  })

  it('uses a saved access token that has not expired', async () => {
    const persist = jest.fn()
    await expect(withAuth(fresh, persist, async auth => auth.accessToken, now)).resolves.toBe('saved-access')
    expect(oauth.refreshAuth).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
  })

  it('persists a refreshed token before the work, even when the work fails', async () => {
    jest.mocked(oauth.refreshAuth).mockResolvedValue(refreshed)
    const persist = jest.fn()
    const failure = new Error('history failed')
    await expect(withAuth(expired, persist, async () => { throw failure }, now)).rejects.toBe(failure)
    expect(persist.mock.calls).toEqual([[refreshed]])
  })

  it('starts the interactive login when the refresh token is rejected', async () => {
    jest.mocked(oauth.refreshAuth).mockRejectedValue(new fetchApi.GrantRejectedError())
    jest.mocked(oauth.authorize).mockResolvedValue(authorized)
    const persist = jest.fn()
    await expect(withAuth(expired, persist, async auth => auth.accessToken, now)).resolves.toBe('login-access')
    expect(persist.mock.calls).toEqual([[authorized]])
    expect(jest.mocked(console.log).mock.calls).toEqual([['BatteryFly rejected the refresh token, starting the interactive login']])
  })

  it('does not open the login page after another refresh failure', async () => {
    const failure = new Error('network down')
    jest.mocked(oauth.refreshAuth).mockRejectedValue(failure)
    await expect(withAuth(expired, jest.fn(), async () => 'unreachable', now)).rejects.toBe(failure)
    expect(oauth.authorize).not.toHaveBeenCalled()
  })

  it('refreshes once when the saved access token is rejected before its expiry', async () => {
    jest.mocked(oauth.refreshAuth).mockResolvedValue(refreshed)
    const persist = jest.fn()
    const work = jest.fn(async (auth: typeof fresh) => {
      if (auth === fresh) throw new fetchApi.SessionRejectedError()
      return auth.accessToken
    })
    await expect(withAuth(fresh, persist, work, now)).resolves.toBe('new-access')
    expect(persist.mock.calls).toEqual([[refreshed]])
    expect(work).toHaveBeenCalledTimes(2)
  })

  it('propagates a rejection of a token that was just issued', async () => {
    jest.mocked(oauth.authorize).mockResolvedValue(authorized)
    const rejection = new fetchApi.SessionRejectedError()
    await expect(withAuth(undefined, jest.fn(), async () => { throw rejection }, now)).rejects.toBe(rejection)
    expect(oauth.refreshAuth).not.toHaveBeenCalled()
  })
})

// [model] History paging: every 30-day range is read until `totalElements` items arrived.
describe('fetchPayments', () => {
  const auth = { accessToken: 'access', refreshToken: 'refresh', expiresAt: 1774000600000, userId: 'user-1' }

  afterEach(() => jest.resetAllMocks())

  it('reads all pages of every 30-day range and drops repeated items', async () => {
    jest.mocked(fetchApi.fetchAccountHistoryPage)
      .mockResolvedValueOnce({ content: [{ id: 1 }], totalElements: 2 })
      .mockResolvedValueOnce({ content: [{ id: 2 }], totalElements: 2 })
      .mockResolvedValueOnce({ content: [{ id: 2 }, { id: 3 }], totalElements: 2 })

    const payments = await fetchPayments(auth, new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-31T00:00:00.000Z'))

    expect(payments).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }])
    expect(jest.mocked(fetchApi.fetchAccountHistoryPage).mock.calls).toEqual([
      ['access', new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-30T23:59:59.999Z'), 0],
      ['access', new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-30T23:59:59.999Z'), 1],
      ['access', new Date('2026-01-31T00:00:00.000Z'), new Date('2026-01-31T00:00:00.000Z'), 0]
    ])
  })

  it('fails when a range ends before its total', async () => {
    jest.mocked(fetchApi.fetchAccountHistoryPage)
      .mockResolvedValueOnce({ content: [{ id: 1 }], totalElements: 3 })
      .mockResolvedValueOnce({ content: [], totalElements: 3 })
    await expect(fetchPayments(auth, new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-02T00:00:00.000Z')))
      .rejects.toThrow('BatteryFly account history ended before totalElements')
  })
})
