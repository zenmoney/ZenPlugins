import { convertHeadersToPlainObject } from '../../../common/network/logging'
import { AccountType } from '../../../types/zenmoney'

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
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Observed response shapes reduced to the fields the entrypoint consumes; see fixtures/provenance.md.
describe('Malanka entrypoint', () => {
  const preferences = { login: 'user@example.com', password: 'fixture-password' }
  const args = { preferences, fromDate: new Date('2026-10-01T00:00:00.000Z'), toDate: new Date('2026-10-31T00:00:00.000Z'), isFirstRun: true, isInBackground: false }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')
  const setData = jest.fn()
  const saveData = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    Object.defineProperty(global, 'ZenMoney', { value: { getData: jest.fn(() => undefined), setData, saveData, isAccountSkipped, locale: '' }, configurable: true })
    isAccountSkipped.mockReturnValue(false)
    jest.mocked(fetchApi.fetchLogin).mockResolvedValue({ ok: true, status: 200, statusText: 'OK', url: '', headers: convertHeadersToPlainObject({}), body: { token: 'jwt', userId: 'user-1' } })
    jest.mocked(fetchApi.fetchBalance).mockResolvedValue({ balance: 0 })
    jest.mocked(fetchApi.fetchPaymentTypes).mockResolvedValue({ 3: 'BALANCE_TOP_UP' })
    jest.mocked(fetchApi.fetchPaymentVariants).mockResolvedValue({ 1: 'BALANCE', 5: 'BANK_CARD' })
    jest.mocked(fetchApi.fetchPaymentHistoryPage).mockResolvedValue({
      content: [{ id: 'p1', paymentType: 3, paymentVariant: 1, amount: 20000, debit: true, time: '2026-10-21T05:52:17.067Z', sessionId: null, reason: null }],
      last: true
    })
    jest.mocked(fetchApi.fetchChargingSessionsPage).mockResolvedValue([])
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  it('logs in, saves the token and returns the wallet with its history', async () => {
    expect(await scrape(args)).toEqual({
      accounts: [{ id: 'malanka-by:user-1', type: AccountType.checking, title: 'Кошелёк Malanka', instrument: 'BYN', balance: 0, syncIds: ['user-1'] }],
      transactions: [{
        hold: false,
        date: new Date('2026-10-21T05:52:17.067Z'),
        movements: [{ id: 'p1', account: { id: 'malanka-by:user-1' }, invoice: null, sum: 200, fee: 0 }, { id: null, account: { type: null, instrument: 'BYN', company: null, syncIds: null }, invoice: null, sum: -200, fee: 0 }],
        merchant: null,
        comment: 'Пополнение баланса'
      }]
    })
    expect(setData.mock.calls).toEqual([['auth', { token: 'jwt', userId: 'user-1' }]])
    expect(saveData).toHaveBeenCalledTimes(1)
    expect(ZenMoney.locale).toBe('ru')
  })

  it('keeps a skipped wallet without loading its history', async () => {
    isAccountSkipped.mockReturnValue(true)
    expect(await scrape(args)).toEqual({
      accounts: [{ id: 'malanka-by:user-1', type: AccountType.checking, title: 'Кошелёк Malanka', instrument: 'BYN', balance: 0, syncIds: ['user-1'] }],
      transactions: []
    })
    expect(fetchApi.fetchPaymentHistoryPage).not.toHaveBeenCalled()
    expect(fetchApi.fetchChargingSessionsPage).not.toHaveBeenCalled()
  })

  it('keeps the new token when loading the history fails', async () => {
    const failure = new Error('history failed')
    jest.mocked(fetchApi.fetchPaymentHistoryPage).mockRejectedValue(failure)
    await expect(scrape(args)).rejects.toBe(failure)
    expect(setData.mock.calls).toEqual([['auth', { token: 'jwt', userId: 'user-1' }]])
    expect(saveData).toHaveBeenCalledTimes(1)
  })
})
