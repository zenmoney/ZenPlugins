import { AccountType } from '../../../types/zenmoney'

jest.mock('../api', () => ({ login: jest.fn(), logout: jest.fn(), fetchAccounts: jest.fn(), fetchDebitCardDetails: jest.fn(), fetchTransactions: jest.fn() }))
const api: typeof import('../api') = jest.requireMock('../api')
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Minimal records reduced from the observed account list, card detail and history (mid 10, 311, 12), anonymized; see fixtures/provenance.md.
const accountList = {
  code: '00',
  mid: 10,
  accList: [{ accName: 'TRAN BINH', accNo: '1234567890', accType: 'D', balance: '22000000', balanceAval: '22000000', ccy: 'VND' }]
}
const cardDetails = [{ cardNoDisplay: '51745300****1234', listAcc: [{ acctNumber: '1234567890', isPrimary: 'Y' }] }]
const history = [
  { amount: '2150', ccy: 'VND', refNo: '00014Y6s-8DubxIM7U', txnDate: '27/11/2026', txnRemark: 'Thanh toan lai thang 11/2026', txnTime: '01:23:40', txnType: '+' },
  { amount: '147000', ccy: 'VND', refNo: '0551CFKg-8DeWKtnQu', txnDate: '16/11/2026', txnRemark: 'REM Tfr Ac:1234567890 O@L_003030_212501_0_0_2992879937___.27240000001.VIETTEL TELECOM.TRAN BINH', txnTime: '11:31:09', txnType: '-' }
]

describe('BIDV SmartBanking entrypoint', () => {
  const preferences = { login: '0901234567', password: 'fixture-password' }
  const args = { preferences, fromDate: new Date(2026, 10, 20), isFirstRun: true, isInBackground: false }
  const auth = { browserId: 'aB3dE5gH7j0901234567', clientId: '1234567' }
  const connection = { keys: { publicKey: 'client-public-key', privateKey: Object.create(null) }, session: { user: '0901234567', ...auth, accessKey: 'access-key' } }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')
  const setData = jest.fn()
  const saveData = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    Object.defineProperty(global, 'ZenMoney', { value: { getData: jest.fn(() => undefined), setData, saveData, isAccountSkipped, locale: '' }, configurable: true })
    isAccountSkipped.mockReturnValue(false)
    jest.mocked(api.login).mockImplementation(async (_preferences, _stored, persist) => {
      persist(auth)
      return connection
    })
    jest.mocked(api.fetchAccounts).mockResolvedValue(accountList)
    jest.mocked(api.fetchDebitCardDetails).mockResolvedValue(cardDetails)
    jest.mocked(api.fetchTransactions).mockResolvedValue(history)
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  it('returns the account with its card and its history from the start date and logs out', async () => {
    expect(await scrape(args)).toEqual({
      accounts: [{ id: '1234567890', type: AccountType.checking, title: '1234567890', instrument: 'VND', syncIds: ['1234567890', '51745300****1234'], balance: 22000000 }],
      transactions: [{
        hold: false,
        date: new Date(2026, 10, 27, 1, 23, 40),
        movements: [{ id: '00014Y6s-8DubxIM7U', account: { id: '1234567890' }, invoice: null, sum: 2150, fee: 0 }],
        merchant: null,
        comment: 'Thanh toan lai thang 11/2026'
      }]
    })
    expect(jest.mocked(api.fetchTransactions).mock.calls).toEqual([[connection, { accNo: '1234567890', accType: 'D' }, args.fromDate]])
    expect(jest.mocked(api.logout).mock.calls).toEqual([[connection]])
    expect(ZenMoney.locale).toBe('vi')
  })

  it('does not load history of a skipped account', async () => {
    isAccountSkipped.mockReturnValue(true)
    expect((await scrape(args)).transactions).toEqual([])
    expect(jest.mocked(api.fetchTransactions)).not.toHaveBeenCalled()
  })

  // Minimal model of the observed list shape without accounts.
  it('[model] rejects a result without supported accounts', async () => {
    jest.mocked(api.fetchAccounts).mockResolvedValue({ ...accountList, accList: [] })
    jest.mocked(api.fetchDebitCardDetails).mockResolvedValue([])
    await expect(scrape(args)).rejects.toThrow('BIDV returned no supported accounts')
    expect(jest.mocked(api.fetchTransactions)).not.toHaveBeenCalled()
  })

  it('keeps the persisted browser identity when a later request fails', async () => {
    const failure = new Error('BIDV account list failed')
    jest.mocked(api.fetchAccounts).mockRejectedValue(failure)
    await expect(scrape(args)).rejects.toBe(failure)
    expect([setData.mock.calls, saveData.mock.calls.length]).toEqual([[['auth', auth]], 1])
  })
})
