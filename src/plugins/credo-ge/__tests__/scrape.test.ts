import { AccountType } from '../../../types/zenmoney'
import { Transaction as CredoTransaction, TransactionType } from '../models'

jest.mock('../api')
jest.mock('../fetchApi')
jest.mock('../converters', () => ({ ...jest.requireActual('../converters'), convertAccounts: jest.fn() }))
const api = jest.requireMock<jest.Mocked<typeof import('../api')>>('../api')
const fetchApi = jest.requireMock<jest.Mocked<typeof import('../fetchApi')>>('../fetchApi')
const { convertAccounts } = jest.requireMock<jest.Mocked<typeof import('../converters')>>('../converters')
const { scrape } = jest.requireActual<typeof import('../index')>('../index')

afterEach(() => { jest.resetAllMocks() })

// A confirmed login must survive a later sync failure. Neither background runs nor an explicit opt-out may start registration.
it.each([
  { isInBackground: true, trustWebDevice: true },
  { isInBackground: false, trustWebDevice: false }
])('saves login without registering a device for %j [model]', async ({ isInBackground, trustWebDevice }) => {
  const saved = { accessToken: 'model-saved' }
  const confirmed = { accessToken: 'model-confirmed', webDeviceId: 'model-device' }
  const preferences = { login: 'model-login', password: 'model-password', trustWebDevice }
  const failure = new Error('model account failure')
  const setData = jest.fn()
  const saveData = jest.fn()
  Object.assign(global, { ZenMoney: { getData: (key: string) => key === 'auth' ? saved : undefined, setData, saveData } })
  api.login.mockResolvedValue({ auth: confirmed })
  api.fetchAccounts.mockImplementation(async () => {
    expect(setData).toHaveBeenCalledWith('auth', confirmed)
    expect(saveData).toHaveBeenCalled()
    throw failure
  })

  await expect(scrape({
    preferences,
    fromDate: new Date('2026-10-01T00:00:00Z'),
    isFirstRun: false,
    isInBackground
  })).rejects.toBe(failure)
  expect(api.login).toHaveBeenCalledWith(preferences, saved, isInBackground, undefined)
  expect(api.registerWebDevice).not.toHaveBeenCalled()
  expect(ZenMoney.locale).toBe('en')
})

// Existing connections have no checkbox value. Save confirmed registration even if the following product request fails.
it('registers by default on a manual sync with legacy preferences [model]', async () => {
  const saved = { accessToken: 'model-old' }
  const auth = { accessToken: 'model-confirmed', webDeviceId: 'model-device' }
  const registered = { ...auth, registrationComplete: true }
  const failure = new Error('model account failure')
  const setData = jest.fn()
  const saveData = jest.fn()
  Object.assign(global, { ZenMoney: { getData: (key: string) => key === 'auth' ? saved : undefined, setData, saveData } })
  api.login.mockResolvedValue({ auth })
  api.registerWebDevice.mockResolvedValue(registered)
  api.fetchAccounts.mockImplementation(async () => {
    expect(setData).toHaveBeenLastCalledWith('auth', registered)
    expect(saveData).toHaveBeenCalledTimes(2)
    throw failure
  })

  await expect(scrape({
    preferences: { login: 'model-login', password: 'model-password' },
    fromDate: new Date('2026-10-01T00:00:00Z'),
    isFirstRun: false,
    isInBackground: false
  })).rejects.toBe(failure)
  expect(api.registerWebDevice).toHaveBeenCalledWith({ auth })
})

// Trust requires a separate confirmation; a failed registration must not discard the successful login.
it('saves login before registration and propagates a registration failure [model]', async () => {
  const auth = { accessToken: 'model-confirmed', webDeviceId: 'model-device' }
  const failure = new Error('registration failed')
  const setData = jest.fn()
  const saveData = jest.fn()
  Object.assign(global, { ZenMoney: { getData: () => undefined, setData, saveData } })
  api.login.mockResolvedValue({ auth })
  api.registerWebDevice.mockImplementation(async () => {
    expect(setData).toHaveBeenCalledWith('auth', auth)
    expect(saveData).toHaveBeenCalled()
    throw failure
  })

  await expect(scrape({
    preferences: { login: 'model-login', password: 'model-password', trustWebDevice: true },
    fromDate: new Date('2026-10-01T00:00:00Z'),
    isFirstRun: true,
    isInBackground: false
  })).rejects.toBe(failure)
  expect(api.fetchAccounts).not.toHaveBeenCalled()
  expect(setData).toHaveBeenCalledTimes(1)
})

it('returns an exchange between own accounts as one transfer without internal grouping keys', async () => {
  // The transactionPagingList records from the 2026-11-01 statement in converters/transactions/conversion.test.ts.
  // The original fixture replaces IDs and the merchant and scales all amounts by a common factor.
  const usdCredit: CredoTransaction = {
    amountEquivalent: 189.49,
    canRepeat: false,
    canReverse: false,
    credit: 73.0,
    currency: 'USD',
    debit: null,
    description: 'Currency exchange',
    isCardBlock: false,
    operationDateTime: '2026-10-29T13:16:00',
    operationType: 'Currency exchange',
    operationTypeId: null,
    stmtEntryId: '270100000000001.000001',
    transactionId: 'FT26302XQ7RB',
    transactionType: null,
    transactionTypeId: 310,
    transactionTypeName: 'Currency_exchange'
  }
  const eurDebit: CredoTransaction = {
    amountEquivalent: 198.22,
    canRepeat: false,
    canReverse: false,
    credit: null,
    currency: 'EUR',
    debit: 68.65,
    description: 'Currency exchange',
    isCardBlock: false,
    operationDateTime: '2026-10-29T13:16:00',
    operationType: 'Currency exchange',
    operationTypeId: null,
    stmtEntryId: '270100000000002.000001',
    transactionId: 'FT26302K4NWD',
    transactionType: null,
    transactionTypeId: 310,
    transactionTypeName: 'Currency_exchange'
  }
  const payment: CredoTransaction = {
    amountEquivalent: 189.49,
    canRepeat: false,
    canReverse: false,
    credit: null,
    currency: 'USD',
    debit: 73.0,
    description: 'Payment - SHOP* ONLINE TBS 73.00 USD 28.10.2026',
    isCardBlock: false,
    operationDateTime: '2026-10-29T13:16:00',
    operationType: 'Card payment',
    operationTypeId: null,
    stmtEntryId: '270100000000003.000001',
    transactionId: 'FT2630201MZP',
    transactionType: TransactionType.AccountWithdrawal,
    transactionTypeId: 545,
    transactionTypeName: 'Card_operation'
  }

  Object.assign(global, { ZenMoney: { getData: () => undefined, setData: () => {}, saveData: () => {}, isAccountSkipped: () => false } })
  api.login.mockResolvedValue({ auth: { accessToken: 'model-access' } })
  api.fetchAccounts.mockResolvedValue([])
  convertAccounts.mockReturnValue([
    { type: AccountType.ccard, title: 'EUR', id: '11', instrument: 'EUR', syncIds: ['11'] },
    { type: AccountType.ccard, title: 'USD', id: '12', instrument: 'USD', syncIds: ['12'] }
  ])
  api.fetchTransactions.mockImplementation(async (_, accountId) => accountId === '11' ? [eurDebit] : [usdCredit, payment])
  fetchApi.fetchCards.mockResolvedValue([])
  fetchApi.fetchDeposits.mockResolvedValue([])
  fetchApi.fetchLoans.mockResolvedValue([])
  fetchApi.fetchBlockedTransactions.mockResolvedValue([])

  const { transactions } = await scrape({
    preferences: { login: 'model-login', password: 'model-password' },
    fromDate: new Date('2026-10-01T00:00:00'),
    isFirstRun: false,
    isInBackground: false
  })

  expect(transactions).toEqual([
    {
      hold: false,
      date: new Date('2026-10-29T13:16:00'),
      movements: [
        { id: 'FT26302K4NWD', account: { id: '11' }, invoice: null, sum: -68.65, fee: 0 },
        { id: 'FT26302XQ7RB', account: { id: '12' }, invoice: null, sum: 73, fee: 0 }
      ],
      merchant: null,
      comment: 'Currency exchange'
    },
    {
      hold: false,
      date: new Date('2026-10-29T13:16:00'),
      movements: [{ id: 'FT2630201MZP', account: { id: '12' }, invoice: null, sum: -73, fee: 0 }],
      merchant: { fullTitle: 'SHOP* ONLINE TBS', mcc: null, location: null },
      comment: null
    }
  ])
})
