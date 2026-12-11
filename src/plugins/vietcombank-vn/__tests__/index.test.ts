import { AccountType } from '../../../types/zenmoney'

jest.mock('../api', () => ({ login: jest.fn(), logout: jest.fn(), fetchAccounts: jest.fn(), fetchTransactions: jest.fn() }))
const api: typeof import('../api') = jest.requireMock('../api')
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Minimal records reduced from the observed account list and history (mid 8, mid 14), anonymized; see fixtures/provenance.md.
const accountList = {
  code: '00',
  DDAccounts: [{ accountNo: '1012345678', accountCurr: 'VND', accountType: 'D', availableBalance: '215408.00' }],
  FDAccounts: [],
  LNAccounts: [],
  cards: []
}
const history = [
  { Amount: '47', CD: '+', Description: 'INTEREST PAYMENT', PostingDate: '2026-11-25', PostingTime: '234732', curCode: 'VND' },
  { Amount: '49,999', CD: '-', Description: 'VISA DEBIT CARD ISSUANCE FEE', PostingDate: '2026-11-03', PostingTime: '174203', curCode: 'VND' }
]

describe('VCB Digibank entrypoint', () => {
  const preferences = { login: '0901234567', password: 'fixture-password' }
  const args = { preferences, fromDate: new Date(2026, 10, 10), isFirstRun: true, isInBackground: false }
  const connection = { keys: { publicKey: 'client-public-key', privateKey: Object.create(null) }, session: { browserId: '0123456789abcdef0123456789abcdef', user: '0901234567', cif: '12345678', sessionId: 'session-1', e: null } }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')
  const setData = jest.fn()
  const saveData = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    Object.defineProperty(global, 'ZenMoney', { value: { getData: jest.fn(() => undefined), setData, saveData, isAccountSkipped, locale: '' }, configurable: true })
    isAccountSkipped.mockReturnValue(false)
    jest.mocked(api.login).mockImplementation(async (_preferences, _stored, persist) => {
      persist({ browserId: '0123456789abcdef0123456789abcdef' })
      return connection
    })
    jest.mocked(api.fetchAccounts).mockResolvedValue(accountList)
    jest.mocked(api.fetchTransactions).mockResolvedValue(history)
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  it('returns the account and its history from the start date and logs out', async () => {
    expect(await scrape(args)).toEqual({
      accounts: [{ id: '1012345678', type: AccountType.checking, title: '1012345678', instrument: 'VND', syncIds: ['1012345678'], balance: 215408 }],
      transactions: [{
        hold: false,
        date: new Date(2026, 10, 25, 23, 47, 32),
        movements: [{ id: null, account: { id: '1012345678' }, invoice: null, sum: 47, fee: 0 }],
        merchant: null,
        comment: 'INTEREST PAYMENT'
      }]
    })
    expect(jest.mocked(api.fetchTransactions).mock.calls).toEqual([[connection, { accountNo: '1012345678', accountType: 'D' }, args.fromDate, undefined]])
    expect(jest.mocked(api.logout).mock.calls).toEqual([[connection]])
    expect(ZenMoney.locale).toBe('vi')
  })

  it('does not load history of a skipped account', async () => {
    isAccountSkipped.mockReturnValue(true)
    expect((await scrape(args)).transactions).toEqual([])
    expect(jest.mocked(api.fetchTransactions)).not.toHaveBeenCalled()
  })

  // Minimal model of the observed list shape with an empty current-account group.
  it('[model] rejects a result without supported accounts', async () => {
    jest.mocked(api.fetchAccounts).mockResolvedValue({ ...accountList, DDAccounts: [] })
    await expect(scrape(args)).rejects.toThrow('VCB returned no supported accounts')
    expect(jest.mocked(api.fetchTransactions)).not.toHaveBeenCalled()
  })

  it('keeps the persisted browser identity when a later request fails', async () => {
    const failure = new Error('VCB account list failed')
    jest.mocked(api.fetchAccounts).mockRejectedValue(failure)
    await expect(scrape(args)).rejects.toBe(failure)
    expect([setData.mock.calls, saveData.mock.calls.length]).toEqual([[['auth', { browserId: '0123456789abcdef0123456789abcdef' }]], 1])
  })
})
