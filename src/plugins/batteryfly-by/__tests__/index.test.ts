import { AccountType } from '../../../types/zenmoney'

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
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Observed responses reduced to the fields the entrypoint consumes; see fixtures/provenance.md.
describe('BatteryFly entrypoint', () => {
  const args = { preferences: {}, fromDate: new Date('2026-04-20T00:00:00.000Z'), toDate: new Date('2026-07-10T00:00:00.000Z'), isFirstRun: true, isInBackground: false }
  const auth = { accessToken: 'access', refreshToken: 'refresh', expiresAt: 4102444800000 }
  const wallet = { id: 'batteryfly-by:5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91', type: AccountType.checking, title: 'BatteryFly Кошелёк', instrument: 'BYN', balance: 9.15, syncIds: ['5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91'] }
  const topUp = {
    hold: false,
    date: new Date('2026-07-03T10:10:56.165Z'),
    movements: [{ id: '910004', account: { id: 'batteryfly-by:5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91' }, invoice: null, sum: 10, fee: 0 }, { id: null, account: { type: AccountType.ccard, instrument: 'BYN', company: null, syncIds: null }, invoice: null, sum: -10, fee: 0 }],
    merchant: null,
    comment: 'Пополнение банковской картой'
  }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')
  const setData = jest.fn()
  const saveData = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    Object.defineProperty(global, 'ZenMoney', { value: { getData: jest.fn(() => undefined), setData, saveData, isAccountSkipped, locale: '' }, configurable: true })
    isAccountSkipped.mockReturnValue(false)
    jest.mocked(oauth.authorize).mockResolvedValue(auth)
    jest.mocked(fetchApi.fetchPaymentMethods).mockResolvedValue({ accountList: [{ id: '5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91', type: 'personal', amount: 9.15, kwAmount: 0 }] })
    jest.mocked(fetchApi.fetchAccountHistoryPage).mockResolvedValue({
      content: [
        { id: 910004, created: '2026-07-03T10:10:56.165931Z', balanceAmount: 10, type: 'ACCOUNT_PAYMENT', subtype: 'TOPUP' },
        { id: 910002, created: '2026-04-25T21:00:01.564421Z', balanceAmount: 50, type: 'KW_ACCOUNT_PAYMENT', subtype: 'KW_COUPON_TOPUP' }
      ],
      totalElements: 2
    })
    jest.mocked(fetchApi.fetchChargingSessionsPage).mockResolvedValue({ content: [], totalElements: 0 })
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  it('logs in, saves the tokens and returns the wallet with its history without PowerBank operations', async () => {
    expect(await scrape(args)).toEqual({ accounts: [wallet], transactions: [topUp] })
    expect(setData.mock.calls).toEqual([['auth', auth]])
    expect(saveData).toHaveBeenCalledTimes(1)
    expect(ZenMoney.locale).toBe('ru')
  })

  it('keeps a skipped wallet without loading its history', async () => {
    isAccountSkipped.mockReturnValue(true)
    expect(await scrape(args)).toEqual({ accounts: [wallet], transactions: [] })
    expect(fetchApi.fetchAccountHistoryPage).not.toHaveBeenCalled()
    expect(fetchApi.fetchChargingSessionsPage).not.toHaveBeenCalled()
  })

  it('keeps the new tokens when loading the history fails', async () => {
    const failure = new Error('history failed')
    jest.mocked(fetchApi.fetchAccountHistoryPage).mockRejectedValue(failure)
    await expect(scrape(args)).rejects.toBe(failure)
    expect(setData.mock.calls).toEqual([['auth', auth]])
    expect(saveData).toHaveBeenCalledTimes(1)
  })
})
