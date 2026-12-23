import { AccountType } from '../../../types/zenmoney'

jest.mock('../fetchApi', () => {
  const actual: typeof import('../fetchApi') = jest.requireActual('../fetchApi')
  return {
    SessionRejectedError: actual.SessionRejectedError,
    isCustomerParameter: actual.isCustomerParameter,
    fetchPaymentCards: jest.fn(),
    fetchCardBalance: jest.fn(),
    fetchOrdersPage: jest.fn(),
    fetchChargingSessionsPage: jest.fn()
  }
})
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Observed response shapes reduced to the fields the entrypoint consumes; see fixtures/provenance.md.
describe('Belorusneft entrypoint', () => {
  const args = { preferences: { phone: '+375290000000' }, fromDate: new Date('2026-11-01T00:00:00.000Z'), toDate: new Date('2026-11-30T00:00:00.000Z'), isFirstRun: false, isInBackground: true }
  const account = { id: 'belorusneft-by:wallet', type: AccountType.checking, title: 'Кошелёк АЗС + Malanka', instrument: 'BYN', balance: 154.85, syncIds: ['wallet'] }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    Object.defineProperty(global, 'ZenMoney', { value: { getData: jest.fn(() => ({ token: 'session' })), setData: jest.fn(), saveData: jest.fn(), isAccountSkipped, locale: '' }, configurable: true })
    isAccountSkipped.mockReturnValue(false)
    jest.mocked(fetchApi.fetchPaymentCards).mockResolvedValue([{ id: 'wallet', type: 'Balance' }])
    jest.mocked(fetchApi.fetchCardBalance).mockResolvedValue({ sum: 154.85 })
    jest.mocked(fetchApi.fetchOrdersPage).mockResolvedValue({
      data: [{
        id: 'order',
        status: 'Completed',
        dateTime: '2026-11-13T08:43:44.6221046+00:00',
        processType: 'Correction',
        paymentCardType: 'Balance',
        paymentCardCodeMasked: '',
        products: [],
        sum: 0,
        sumRequired: 154.85,
        currency: { codeSymbolic: 'BYN' },
        parameters: [{ key: 'IsLegacyBalanceTransfer', value: true }, { key: 'CorrectionType', value: 'Credit' }]
      }]
    })
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  it('synchronizes in the background with the saved token', async () => {
    expect(await scrape(args)).toEqual({
      accounts: [account],
      transactions: [{
        hold: false,
        date: new Date('2026-11-13T08:43:44.622Z'),
        movements: [{ id: 'order', account: { id: 'belorusneft-by:wallet' }, invoice: null, sum: 154.85, fee: 0 }],
        merchant: null,
        comment: 'Перенос баланса из приложения Malanka'
      }]
    })
    expect(ZenMoney.locale).toBe('ru')
  })

  it('keeps a skipped wallet without loading its history', async () => {
    isAccountSkipped.mockReturnValue(true)
    expect(await scrape(args)).toEqual({ accounts: [account], transactions: [] })
    expect(fetchApi.fetchOrdersPage).not.toHaveBeenCalled()
  })
})
