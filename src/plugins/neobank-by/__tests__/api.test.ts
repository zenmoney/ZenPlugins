import { InvalidLoginOrPasswordError, InvalidPreferencesError, ZPAPIError } from '../../../errors'

jest.mock('../fetchApi', () => ({ fetchLogin: jest.fn(), fetchOverview: jest.fn(), fetchBalances: jest.fn(), fetchStatement: jest.fn() }))
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { createDeviceUdid, fetchAccounts, fetchTransactions, parseDeviceUdid, parseSession }: typeof import('../api') = jest.requireActual('../api')

afterEach(() => {
  jest.resetAllMocks()
})

// Responses observed on 2026-12-13 and 2026-12-15 (see fixtures/provenance.md), reduced to the consumed fields;
// tokens are fixture values.
const preferences = { login: ' ivanov2026 ', password: 'fixture-password' }
const deviceUdid = '0123abcd-4567-89ab-cdef-0123456789ab'
const loggedIn = { errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: 'fixture-refresh-token', sessionToken: 'fixture-new-session-token' }
const overview = {
  errorInfo: { error: '0', errorText: 'Успешно' },
  overviewResponse: {
    status: { totalStatus: 0 },
    cardAccount: [{ internalAccountId: '3021111111111' }, { internalAccountId: '4002222222222' }],
    currentAccount: [{ internalAccountId: '200033333333' }]
  }
}
const balances = {
  errorInfo: { error: '0', errorText: 'Успешно' },
  balances: [
    { amount: 0, available: 0, internalAccountId: '3021111111111' },
    { amount: 0, available: 0, internalAccountId: '4002222222222' },
    { amount: 0, available: 0, internalAccountId: '200033333333' }
  ]
}
const sessionNotFound = { errorInfo: { error: '10001', errorText: 'Сессия не найдена' } }

describe('Neobank accounts and session', () => {
  it('uses the stored session without logging in, also after the credentials were changed', async () => {
    const persist = jest.fn()
    jest.mocked(fetchApi.fetchOverview).mockResolvedValueOnce(overview)
    jest.mocked(fetchApi.fetchBalances).mockResolvedValueOnce(balances)

    expect(await fetchAccounts({ login: 'petrov2026', password: 'other-password' }, deviceUdid, { token: 'fixture-session-token' }, persist))
      .toEqual({ session: { token: 'fixture-session-token' }, overview, balances })
    expect({
      login: jest.mocked(fetchApi.fetchLogin).mock.calls,
      overview: jest.mocked(fetchApi.fetchOverview).mock.calls,
      balances: jest.mocked(fetchApi.fetchBalances).mock.calls,
      persisted: persist.mock.calls
    }).toEqual({
      login: [],
      overview: [['fixture-session-token']],
      balances: [['fixture-session-token', [
        { internalAccountId: '3021111111111', kind: 'card' },
        { internalAccountId: '4002222222222', kind: 'card' },
        { internalAccountId: '200033333333', kind: 'current' }
      ]]],
      persisted: []
    })
  })

  // `10001` was observed for a session after 17 idle minutes and for a token the bank does not know.
  it('logs in when the bank does not know the stored session and persists the new session before using it', async () => {
    const persist = jest.fn()
    jest.mocked(fetchApi.fetchOverview)
      .mockResolvedValueOnce(sessionNotFound)
      .mockImplementationOnce(async () => {
        expect(persist.mock.calls).toEqual([[{ token: 'fixture-new-session-token' }]])
        return overview
      })
    jest.mocked(fetchApi.fetchLogin).mockResolvedValueOnce(loggedIn)
    jest.mocked(fetchApi.fetchBalances).mockResolvedValueOnce(balances)

    expect(await fetchAccounts(preferences, deviceUdid, { token: 'fixture-session-token' }, persist))
      .toEqual({ session: { token: 'fixture-new-session-token' }, overview, balances })
    expect({
      login: jest.mocked(fetchApi.fetchLogin).mock.calls,
      overview: jest.mocked(fetchApi.fetchOverview).mock.calls
    }).toEqual({
      login: [['ivanov2026', 'fixture-password', deviceUdid]],
      overview: [['fixture-session-token'], ['fixture-new-session-token']]
    })
  })

  it('logs in without a stored session', async () => {
    const persist = jest.fn()
    jest.mocked(fetchApi.fetchLogin).mockResolvedValueOnce(loggedIn)
    jest.mocked(fetchApi.fetchOverview).mockResolvedValueOnce(overview)
    jest.mocked(fetchApi.fetchBalances).mockResolvedValueOnce(balances)

    expect(await fetchAccounts(preferences, deviceUdid, undefined, persist)).toEqual({ session: { token: 'fixture-new-session-token' }, overview, balances })
    expect([persist.mock.calls, jest.mocked(fetchApi.fetchOverview).mock.calls]).toEqual([[[{ token: 'fixture-new-session-token' }]], [['fixture-new-session-token']]])
  })

  // 10004 is the web client's `LOGIN_ERROR`; it was observed for a login that is not registered.
  it('reports a rejected login without persisting anything', async () => {
    const persist = jest.fn()
    jest.mocked(fetchApi.fetchLogin).mockResolvedValueOnce({ errorInfo: { error: '10004', errorText: 'Внимание! Пользователь ivanov2026 не зарегистрирован.' } })

    const error = await fetchAccounts(preferences, deviceUdid, undefined, persist).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(InvalidLoginOrPasswordError)
    expect(error).toMatchObject({ message: 'Неверный логин или пароль интернет-банка Нео Банк Азия' })
    expect([persist.mock.calls, jest.mocked(fetchApi.fetchOverview).mock.calls]).toEqual([[], []])
  })

  // [model] A transport failure while checking the stored session is not proof that the session is gone:
  // it propagates unchanged, without a password login and without touching the stored session.
  it('[model] propagates a failure of the stored session check without logging in', async () => {
    const persist = jest.fn()
    const failure = new TypeError('Network request failed')
    jest.mocked(fetchApi.fetchOverview).mockRejectedValueOnce(failure)

    await expect(fetchAccounts(preferences, deviceUdid, { token: 'fixture-session-token' }, persist)).rejects.toBe(failure)
    expect([jest.mocked(fetchApi.fetchLogin).mock.calls, persist.mock.calls]).toEqual([[], []])
  })

  // [model] Empty credentials are a settings problem detected locally, before any request.
  it('[model] asks for the credentials without a request when they are empty', async () => {
    await expect(fetchAccounts({ login: ' ', password: 'fixture-password' }, deviceUdid, undefined, jest.fn())).rejects.toBeInstanceOf(InvalidPreferencesError)
    expect(jest.mocked(fetchApi.fetchLogin)).not.toHaveBeenCalled()
  })
})

describe('Neobank stored state', () => {
  // [model] Generated device identifiers pass the same validation as stored ones; malformed stored state is ignored.
  it('[model] creates device identifiers in the layout it accepts from storage', () => {
    const created = createDeviceUdid()
    expect(created).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(parseDeviceUdid(created)).toBe(created)
    expect([parseDeviceUdid(undefined), parseDeviceUdid('IB'), parseDeviceUdid(42)]).toEqual([undefined, undefined, undefined])
  })

  // [model] Only a stored object with a non-empty token is a session; anything else leads to a password login.
  it('[model] accepts only a stored session with a token', () => {
    expect([parseSession({ token: 'fixture-session-token' }), parseSession(undefined), parseSession({ token: '' }), parseSession('fixture-session-token')])
      .toEqual([{ token: 'fixture-session-token' }, undefined, undefined, undefined])
  })
})

describe('Neobank statements', () => {
  const session = { token: 'fixture-session-token' }
  const fromDate = new Date('2026-06-16T00:00:00.000+03:00')
  const toDate = new Date('2026-12-13T23:59:59.999+03:00')
  const sevenDays = 7 * 86400000
  const operation = { operationName: 'Выдача части на другой счет', operationDate: 1782462013000 }

  // Card statements select operations by posting date, so the upper bound covers the posting lag.
  it('moves the upper bound past the posting lag', async () => {
    jest.mocked(fetchApi.fetchStatement).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, operations: [operation] })
    const fetchParams = { kind: 'card' as const, internalAccountId: '4002222222222', currencyCode: '933', accountType: '1' }

    expect(await fetchTransactions(session, fetchParams, fromDate, toDate)).toEqual([operation])
    expect(jest.mocked(fetchApi.fetchStatement).mock.calls).toEqual([['fixture-session-token', fetchParams, fromDate, new Date(toDate.getTime() + sevenDays)]])
  })

  it('requests up to a week after now without an upper date', async () => {
    const now = new Date('2026-12-13T23:05:22.000+03:00')
    jest.mocked(fetchApi.fetchStatement).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, operations: [operation] })
    const fetchParams = { kind: 'current' as const, internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }

    await fetchTransactions(session, fetchParams, fromDate, undefined, now)

    expect(jest.mocked(fetchApi.fetchStatement).mock.calls).toEqual([['fixture-session-token', fetchParams, fromDate, new Date(now.getTime() + sevenDays)]])
  })

  // An empty interval was answered without the `operations` field.
  it('returns no operations for an empty statement', async () => {
    jest.mocked(fetchApi.fetchStatement).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, accountNumber: '3021111111111' })

    expect(await fetchTransactions(session, { kind: 'card', internalAccountId: '3021111111111', currencyCode: '840', accountType: '1' }, fromDate, toDate)).toEqual([])
  })

  // A session that ends during the synchronization is not recovered: the run fails with an ordinary error.
  it('fails with an ordinary error when the session is not found', async () => {
    jest.mocked(fetchApi.fetchStatement).mockResolvedValueOnce(sessionNotFound)

    const error = await fetchTransactions(session, { kind: 'current', internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }, fromDate, toDate).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })
})
