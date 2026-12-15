import { InvalidLoginOrPasswordError, InvalidPreferencesError, ZPAPIError } from '../../../errors'

jest.mock('../fetchApi', () => ({ callLogin: jest.fn(), callSessionService: jest.fn() }))
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { createDeviceUdid, fetchAccounts, fetchTransactions, login, parseDeviceUdid }: typeof import('../api') = jest.requireActual('../api')

afterEach(() => {
  jest.resetAllMocks()
})

// Responses observed on 2026-12-13 (see fixtures/provenance.md), reduced to the consumed fields; tokens are fixture values.
describe('Neobank login', () => {
  const deviceUdid = '0123abcd-4567-89ab-cdef-0123456789ab'

  it('returns the session token', async () => {
    jest.mocked(fetchApi.callLogin).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: 'fixture-refresh-token', sessionToken: 'fixture-session-token' })

    expect(await login({ login: ' ivanov2026 ', password: 'fixture-password' }, deviceUdid)).toEqual({ token: 'fixture-session-token' })
    expect(jest.mocked(fetchApi.callLogin).mock.calls).toEqual([['ivanov2026', 'fixture-password', deviceUdid]])
  })

  // 10004 is the web client's `LOGIN_ERROR`; it was observed for a login that is not registered.
  it('reports a rejected login', async () => {
    jest.mocked(fetchApi.callLogin).mockResolvedValueOnce({ errorInfo: { error: '10004', errorText: 'Внимание! Пользователь ivanov2026 не зарегистрирован.' } })

    const error = await login({ login: 'ivanov2026', password: 'fixture-password' }, deviceUdid).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(InvalidLoginOrPasswordError)
    expect(error).toMatchObject({ message: 'Неверный логин или пароль интернет-банка Нео Банк Азия' })
  })

  it('asks for the credentials without a request when they are empty', async () => {
    await expect(login({ login: ' ', password: 'fixture-password' }, deviceUdid)).rejects.toBeInstanceOf(InvalidPreferencesError)
    expect(jest.mocked(fetchApi.callLogin)).not.toHaveBeenCalled()
  })
})

describe('Neobank device identifier', () => {
  it('creates identifiers in the layout it accepts from storage', () => {
    const created = createDeviceUdid()
    expect(created).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(parseDeviceUdid(created)).toBe(created)
    expect([parseDeviceUdid(undefined), parseDeviceUdid('IB'), parseDeviceUdid(42)]).toEqual([undefined, undefined, undefined])
  })
})

describe('Neobank accounts', () => {
  it('requests the overview as the web client does and the balances of its card and current accounts', async () => {
    const session = { token: 'fixture-session-token' }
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
    jest.mocked(fetchApi.callSessionService).mockResolvedValueOnce(overview).mockResolvedValueOnce(balances)

    expect(await fetchAccounts(session)).toEqual({ overview, balances })
    expect(jest.mocked(fetchApi.callSessionService).mock.calls).toEqual([
      ['fixture-session-token', 'products/getUserAccountsOverview', { cardAccount: {}, currentAccount: {}, creditAccount: {}, depositAccount: {}, additionCardAccount: {}, corpoCardAccount: {}, returnStatus: 1, stateFilter2: {} }],
      ['fixture-session-token', 'products/getAccountsBalances', {
        accounts: [
          { internalAccountId: '3021111111111', productType: 3 },
          { internalAccountId: '4002222222222', productType: 3 },
          { internalAccountId: '200033333333', productType: 1 }
        ]
      }]
    ])
  })
})

describe('Neobank statements', () => {
  const session = { token: 'fixture-session-token' }
  const fromDate = new Date('2026-06-16T00:00:00.000+03:00')
  const toDate = new Date('2026-12-13T23:59:59.999+03:00')
  const sevenDays = 7 * 86400000
  const operation = { operationName: 'Выдача части на другой счет', operationDate: 1782462013000 }

  // Card statements select operations by posting date, so the upper bound covers the posting lag.
  it('requests a card account statement by the account and moves the upper bound past the posting lag', async () => {
    jest.mocked(fetchApi.callSessionService).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, operations: [operation] })

    const operations = await fetchTransactions(session, { kind: 'card', internalAccountId: '4002222222222', currencyCode: '933', accountType: '1' }, fromDate, toDate)

    expect(operations).toEqual([operation])
    expect(jest.mocked(fetchApi.callSessionService).mock.calls).toEqual([[
      'fixture-session-token',
      'products/getCardAccountStatement',
      { internalAccountId: '4002222222222', reportData: { from: fromDate.getTime(), till: toDate.getTime() + sevenDays } }
    ]])
  })

  it('requests a current account statement up to a week after now without an upper date', async () => {
    const now = new Date('2026-12-13T23:05:22.000+03:00')
    jest.mocked(fetchApi.callSessionService).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, operations: [operation] })

    await fetchTransactions(session, { kind: 'current', internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }, fromDate, undefined, now)

    expect(jest.mocked(fetchApi.callSessionService).mock.calls).toEqual([[
      'fixture-session-token',
      'products/getCurrentAccountStatement',
      { currencyCode: '933', internalAccountId: '200033333333', accountType: '5', reportData: { from: fromDate.getTime(), till: now.getTime() + sevenDays } }
    ]])
  })

  // An empty interval was answered without the `operations` field.
  it('returns no operations for an empty statement', async () => {
    jest.mocked(fetchApi.callSessionService).mockResolvedValueOnce({ errorInfo: { error: '0', errorText: 'Успешно' }, accountNumber: '3021111111111' })

    expect(await fetchTransactions(session, { kind: 'card', internalAccountId: '3021111111111', currencyCode: '840', accountType: '1' }, fromDate, toDate)).toEqual([])
  })

  // Observed for a request with an unknown session token.
  it('fails with an ordinary error when the session is not found', async () => {
    jest.mocked(fetchApi.callSessionService).mockResolvedValueOnce({ errorInfo: { error: '10001', errorText: 'Сессия не найдена' } })

    const error = await fetchTransactions(session, { kind: 'current', internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }, fromDate, toDate).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })
})
