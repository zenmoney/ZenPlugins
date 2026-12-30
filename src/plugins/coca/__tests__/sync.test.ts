import { AccountOrCard, AccountType, Transaction } from '../../../types/zenmoney'
jest.mock('../api')
jest.mock('../converters')
const api = jest.requireMock<typeof import('../api')>('../api')
const converters = jest.requireMock<typeof import('../converters')>('../converters')
const { scrape } = jest.requireActual<typeof import('../index')>('../index')

// Exercise orchestration after the provider boundary. These local domain objects do not model bank responses.
describe('[model] COCA shared history', () => {
  const args = {
    fromDate: new Date('2026-01-01T00:00:00Z'),
    isInBackground: true,
    isFirstRun: false,
    preferences: { email: 'user@example.invalid' }
  }
  const accounts: AccountOrCard[] = [
    { type: AccountType.checking, title: 'First', instrument: 'USD', id: 'a', syncIds: ['a'] },
    { type: AccountType.checking, title: 'Second', instrument: 'EUR', id: 'b', syncIds: ['b'] }
  ]
  const wallet = { type: AccountType.checking, title: 'COCA Crypto', instrument: 'USD', id: 'crypto-USD', syncIds: ['crypto-USD'], balance: 0 }
  const saveData = jest.fn()
  const setData = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    jest.resetAllMocks()
    Object.defineProperty(globalThis, 'ZenMoney', {
      configurable: true, value: { getData: jest.fn(), setData, saveData, isAccountSkipped }
    })
    jest.mocked(api.walletSettings).mockReturnValue([])
    jest.mocked(api.wantsBanking).mockReturnValue(true)
    jest.mocked(api.login).mockResolvedValue('bank-session')
    jest.mocked(converters.convertAccounts).mockReturnValue({
      accounts, fetchParams: { chain: 8453 }, primaryWallet: { address: 'base-address', balanceUsd: 0 }
    })
  })

  it('keeps both accounts and omits the shared request when both are skipped', async () => {
    isAccountSkipped.mockReturnValue(true)
    await expect(scrape(args)).resolves.toEqual({ accounts: [...accounts, wallet], transactions: [] })
    expect(api.fetchTransactions).not.toHaveBeenCalled()
    expect(ZenMoney.locale).toBe('en')
  })

  it('counts the primary Base address once and keeps the USD crypto account out of banking history', async () => {
    jest.mocked(api.walletSettings).mockReturnValue([
      { network: 'base', address: 'base-address' },
      { network: 'ethereum', address: 'base-address' }
    ])
    jest.mocked(converters.convertAccounts).mockReturnValue({
      accounts, fetchParams: { chain: 8453 }, primaryWallet: { address: 'base-address', balanceUsd: 50 }
    })
    jest.mocked(api.fetchWallets).mockResolvedValue([])
    jest.mocked(api.fetchTransactions).mockResolvedValue([])
    jest.mocked(converters.convertTransactions).mockReturnValue([])
    await expect(scrape(args)).resolves.toEqual({ accounts: [...accounts, { ...wallet, balance: 50 }], transactions: [] })
    expect(api.fetchWallets).toHaveBeenCalledWith([{ network: 'ethereum', address: 'base-address' }])
    expect(api.fetchTransactions).toHaveBeenCalledTimes(1)
    expect(converters.convertTransactions).toHaveBeenCalledWith([], accounts, args.fromDate, undefined)
  })

  it('loads one page sequence and keeps a transfer affecting an included account', async () => {
    isAccountSkipped.mockImplementation(id => id === 'a')
    const transfer: Transaction = {
      date: args.fromDate,
      hold: false,
      merchant: null,
      comment: null,
      movements: [
        { account: { id: 'a' }, id: 'debit', invoice: null, fee: 0, sum: -5 },
        { account: { id: 'b' }, id: 'credit', invoice: null, fee: 0, sum: 4 }
      ]
    }
    const skipped: Transaction = {
      date: args.fromDate,
      hold: false,
      merchant: null,
      comment: null,
      movements: [{ account: { id: 'a' }, id: 'purchase', invoice: null, fee: 0, sum: -2 }]
    }
    jest.mocked(converters.convertTransactions).mockReturnValue([transfer, skipped])
    await expect(scrape(args)).resolves.toEqual({ accounts: [...accounts, wallet], transactions: [transfer] })
    expect(api.fetchTransactions).toHaveBeenCalledTimes(1)
  })

  it('persists rotated credentials before a later history error and rejects the sync', async () => {
    const state = { token: 'new', identity: 'test', refresh: 'rotated' }
    jest.mocked(api.login).mockImplementation(async (_, email, background, persist) => {
      persist(state)
      return 'bank-session'
    })
    const failure = new Error('History unavailable')
    jest.mocked(api.fetchTransactions).mockRejectedValue(failure)
    await expect(scrape(args)).rejects.toBe(failure)
    expect(setData).toHaveBeenCalledWith('session', state)
    expect(saveData.mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(api.fetchAccounts).mock.invocationCallOrder[0])
  })
})
