import { AccountType } from '../../../types/zenmoney'

jest.mock('../api')
jest.mock('../fetchApi')
jest.mock('../converters', () => ({
  ...jest.requireActual('../converters'),
  convertAccounts: jest.fn(),
  mergeForeignCurrencyPairs: jest.fn()
}))
const api = jest.requireMock<jest.Mocked<typeof import('../api')>>('../api')
const fetchApi = jest.requireMock<jest.Mocked<typeof import('../fetchApi')>>('../fetchApi')
const { convertAccounts, mergeForeignCurrencyPairs } = jest.requireMock<jest.Mocked<typeof import('../converters')>>('../converters')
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

// After FX matching, scrape must group the exchange legs and strip internal keys from every result.
it('returns one transfer and a separate payment without grouping keys [model]', async () => {
  Object.assign(global, { ZenMoney: { getData: () => undefined, setData: () => {}, saveData: () => {}, isAccountSkipped: () => false } })
  api.login.mockResolvedValue({ auth: { accessToken: 'model-access' } })
  api.fetchAccounts.mockResolvedValue([])
  convertAccounts.mockReturnValue([
    { type: AccountType.ccard, title: 'EUR', id: '11', instrument: 'EUR', syncIds: ['11'] },
    { type: AccountType.ccard, title: 'USD', id: '12', instrument: 'USD', syncIds: ['12'] }
  ])
  api.fetchTransactions.mockResolvedValue([])
  fetchApi.fetchCards.mockResolvedValue([])
  fetchApi.fetchDeposits.mockResolvedValue([])
  fetchApi.fetchLoans.mockResolvedValue([])
  fetchApi.fetchBlockedTransactions.mockResolvedValue([])
  mergeForeignCurrencyPairs.mockReturnValue([
    {
      hold: false,
      date: new Date('2026-10-02T12:00:00Z'),
      movements: [{ id: 'debit', account: { id: '11' }, invoice: null, sum: -10, fee: 0 }],
      merchant: null,
      comment: 'Exchange',
      groupKeys: ['model-exchange']
    },
    {
      hold: false,
      date: new Date('2026-10-02T12:00:00Z'),
      movements: [{ id: 'credit', account: { id: '12' }, invoice: null, sum: 11, fee: 0 }],
      merchant: null,
      comment: 'Exchange',
      groupKeys: ['model-exchange']
    },
    {
      hold: false,
      date: new Date('2026-10-02T12:00:00Z'),
      movements: [{ id: 'payment', account: { id: '12' }, invoice: null, sum: -11, fee: 0 }],
      merchant: { fullTitle: 'Model shop', mcc: null, location: null },
      comment: null,
      groupKeys: [null]
    }
  ])

  const { transactions } = await scrape({
    preferences: { login: 'model-login', password: 'model-password' },
    fromDate: new Date('2026-10-01T00:00:00Z'),
    isFirstRun: false,
    isInBackground: false
  })

  expect(transactions).toStrictEqual([
    {
      hold: false,
      date: new Date('2026-10-02T12:00:00Z'),
      movements: [
        { id: 'debit', account: { id: '11' }, invoice: null, sum: -10, fee: 0 },
        { id: 'credit', account: { id: '12' }, invoice: null, sum: 11, fee: 0 }
      ],
      merchant: null,
      comment: 'Exchange'
    },
    {
      hold: false,
      date: new Date('2026-10-02T12:00:00Z'),
      movements: [{ id: 'payment', account: { id: '12' }, invoice: null, sum: -11, fee: 0 }],
      merchant: { fullTitle: 'Model shop', mcc: null, location: null },
      comment: null
    }
  ])
})
