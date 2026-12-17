import type { Session } from '../api'

jest.mock('../api', () => ({ createDenizBankApi: jest.fn() }))
const mockedApi = jest.requireMock<typeof import('../api')>('../api')
const { scrape } = jest.requireActual<typeof import('../index')>('../index')

it('persists confirmed authentication updates before propagating a later failure [model]', async () => {
  // Model invariant: neither a financial loading failure nor a preference change undoes confirmed authentication.
  const failure = new Error('Loading failed')
  const initial: Session = { clientId: 'client', encryptionKey: 'key', token: 'initial', createdDate: new Date('2026-11-15T00:00:00Z'), timeoutSeconds: 1800 }
  const rotated: Session = { clientId: 'client', encryptionKey: 'key', token: 'rotated', createdDate: new Date('2026-11-15T00:00:00Z'), timeoutSeconds: 1800 }
  const setData = jest.fn()
  const saveData = jest.fn()
  const zenMoney: Partial<typeof ZenMoney> = { getData: jest.fn(() => null), setData, saveData }
  global.ZenMoney = zenMoney as typeof ZenMoney
  const login = jest.fn(async () => initial)
  jest.mocked(mockedApi.createDenizBankApi).mockImplementation(onUpdate => ({
    login,
    fetchCards: async () => { onUpdate?.(rotated); throw failure }
  } as unknown as ReturnType<typeof mockedApi.createDenizBankApi>))
  await expect(scrape({ preferences: { login: 'changed', password: 'changed' }, fromDate: new Date('2026-11-01T00:00:00Z'), toDate: new Date('2026-11-15T00:00:00Z'), isInBackground: false, isFirstRun: false })).rejects.toBe(failure)
  expect(login).toHaveBeenCalledWith({ login: 'changed', password: 'changed' }, false, undefined)
  expect(setData.mock.calls).toEqual([['session', initial], ['session', rotated]])
  expect(saveData).toHaveBeenCalledTimes(2)
  expect(ZenMoney.locale).toBe('tr')
})

it('passes the cards to the account conversion [model]', async () => {
  // Model invariant: the cards returned by the api reach the account conversion, so that a card identifies the account it uses.
  const session: Session = { clientId: 'client', token: 'token', encryptionKey: 'key', createdDate: new Date('2026-11-01T00:00:00Z'), timeoutSeconds: 1800 }
  const zenMoney: Partial<typeof ZenMoney> = { getData: jest.fn(() => null), setData: jest.fn(), saveData: jest.fn(), isAccountSkipped: jest.fn(() => false) }
  global.ZenMoney = zenMoney as typeof ZenMoney
  jest.mocked(mockedApi.createDenizBankApi).mockReturnValue({
    login: async () => session,
    fetchCards: async () => [{ guid: 'card', name: 'BankaKartım', maskedCardNumber: '5295 45** **** 9753', currency: 'TRY', account: 'account-number' }],
    fetchCardTransactions: async () => [],
    fetchAccounts: async () => [{ id: 'account', iban: 'TR000000000000000000000000', number: 'account-number', name: 'Account', currency: 'TRY', balance: 0, available: 0 }],
    fetchTransactions: async () => []
  } as unknown as ReturnType<typeof mockedApi.createDenizBankApi>)

  const result = await scrape({ preferences: { login: 'user', password: 'password' }, fromDate: new Date('2026-11-01T00:00:00Z'), toDate: new Date('2026-11-18T00:00:00Z'), isInBackground: false, isFirstRun: false })

  expect(result.accounts).toEqual([
    {
      id: 'account',
      type: 'ccard',
      title: 'Account',
      instrument: 'TRY',
      balance: 0,
      available: 0,
      creditLimit: 0,
      syncIds: ['TR000000000000000000000000', '5295 45** **** 9753']
    }
  ])
})

// Model invariant: the descriptions of the records of the card that an activity names reach the conversion when none
// of them lies within 3 seconds of the activity. The activity and the merchant names come from the stored sync of
// 5 Nov 2026 for 21 Oct – 5 Nov (build 71), whose activities of 20 Oct have no card records; the stored report masks
// the identifiers and the raw values, so the card record is a stand-in whose time and sum are those of another
// activity of the same card, and `usageType` and `remainingBalance` carry the values of the public activity fixture.
// The record is in the currency of the account, so its amount is not read. Card digits are replaced.
it('reads the merchant of an activity without a matched record from the records of its card [model]', async () => {
  const session: Session = { clientId: 'client', encryptionKey: 'key', token: 'token', createdDate: new Date('2026-11-05T00:00:00Z'), timeoutSeconds: 570 }
  global.ZenMoney = {
    getData: jest.fn(() => null),
    setData: jest.fn(),
    saveData: jest.fn(),
    isAccountSkipped: jest.fn(() => false)
  } as unknown as typeof ZenMoney
  jest.mocked(mockedApi.createDenizBankApi).mockReturnValue({
    login: async () => session,
    fetchCards: async () => [
      { guid: 'card', name: 'BankaKartım Temassız Hazır', maskedCardNumber: '5295 45** **** 9753', currency: 'TRY', account: '00001-1000001-001' }
    ],
    fetchCardTransactions: async () => [
      { date: new Date('2026-10-21T12:45:08+03:00'), amount: -41.5, currency: 'TRY', description: 'MIGROS-MENDERES MJET', name: 'Sanal Pos satış', usageType: 'Outcome' }
    ],
    fetchAccounts: async () => [
      { id: 'TRY-ACCOUNT-WITH-CARDS-00000000000000000000', iban: 'TR000000000000000000000001', number: '00001-1000001-001', name: 'JORDAN TAYLOR', currency: 'TRY', balance: 11899.71, available: 11899.71 }
    ],
    fetchTransactions: async () => [
      {
        id: 'purchase_before_period',
        date: new Date('2026-10-20T17:56:07+03:00'),
        amount: -219.9,
        currency: 'TRY',
        description: 'Harcama - MIGROS-MENDERES MJET MERSIN TR  (POS - ****9753)',
        usageType: 'Outcome',
        remainingBalance: 20044.62
      }
    ]
  } as unknown as ReturnType<typeof mockedApi.createDenizBankApi>)

  const result = await scrape({
    preferences: { login: 'login', password: 'password' },
    fromDate: new Date('2026-10-21T00:00:00+03:00'),
    isInBackground: false,
    isFirstRun: false
  })

  expect(result.transactions).toEqual([
    {
      hold: false,
      date: new Date('2026-10-20T17:56:07+03:00'),
      movements: [
        {
          id: 'purchase_before_period',
          account: { id: 'TRY-ACCOUNT-WITH-CARDS-00000000000000000000' },
          sum: -219.9,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'MIGROS-MENDERES MJET', city: 'MERSIN', country: 'TR', mcc: null, location: null },
      comment: null
    }
  ])
})

it('requests the activities of one account at a time [model]', async () => {
  // Model invariant: the next activities request starts only after the previous one has finished.
  const session: Session = { clientId: 'client', token: 'token', encryptionKey: 'key', createdDate: new Date('2026-11-01T00:00:00Z'), timeoutSeconds: 570 }
  const zenMoney: Partial<typeof ZenMoney> = { getData: jest.fn(() => null), setData: jest.fn(), saveData: jest.fn(), isAccountSkipped: jest.fn(() => false) }
  global.ZenMoney = zenMoney as typeof ZenMoney
  let active = 0
  let maxActive = 0
  const fetchTransactions = jest.fn(async () => {
    maxActive = Math.max(maxActive, ++active)
    await Promise.resolve()
    active--
    return []
  })
  jest.mocked(mockedApi.createDenizBankApi).mockReturnValue({
    login: async () => session,
    fetchCards: async () => [],
    fetchAccounts: async () => ['1', '2', '3'].map(id => ({ id, iban: `TR00000000000000000000000${id}`, number: id, name: 'Account', currency: 'TRY', balance: 0, available: 0 })),
    fetchTransactions
  } as unknown as ReturnType<typeof mockedApi.createDenizBankApi>)

  await scrape({ preferences: { login: 'user', password: 'password' }, fromDate: new Date('2026-11-01T00:00:00Z'), isInBackground: false, isFirstRun: false })

  expect(fetchTransactions).toHaveBeenCalledTimes(3)
  expect(maxActive).toBe(1)
})
