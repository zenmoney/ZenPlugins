import { AccountType } from '../../../types/zenmoney'

jest.mock('../api', () => ({ ...jest.requireActual('../api'), login: jest.fn(), fetchAccounts: jest.fn(), fetchTransactions: jest.fn() }))
const api: typeof import('../api') = jest.requireMock('../api')
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Minimal records reduced from the observed overview, balances and statements of 2026-12-13, anonymized;
// see fixtures/provenance.md.
const overview = {
  errorInfo: { error: '0', errorText: 'Успешно' },
  overviewResponse: {
    status: { totalStatus: 0 },
    cardAccount: [{
      internalAccountId: '4002222222222',
      currency: '933',
      productName: 'Visa Virtuon, BYN  SV',
      accountType: '1',
      ibanNum: 'BY50AEBK3014R030022222222222',
      cards: [{ cardNumberMasked: '4*** **** **** 1234' }]
    }],
    currentAccount: [{
      internalAccountId: '200033333333',
      currency: '933',
      personalizedName: 'BYN Текущий счет',
      accountType: '5',
      ibanNum: 'BY30AEBK3014R030033333333333'
    }]
  }
}
const balances = {
  errorInfo: { error: '0', errorText: 'Успешно' },
  balances: [
    { amount: 0, available: 0, internalAccountId: '4002222222222' },
    { amount: 0, available: 0, internalAccountId: '200033333333' }
  ]
}
const currentOperations = [
  { operationName: 'Дополнительный взнос', operationDate: 1779103737000, transactionDate: 1779103737000, operationAmount: 2110.35, operationCurrency: '933', transactionAmount: 764.62, transactionCurrency: '840', operationSign: '1' },
  { operationName: 'Выдача части на другой счет', operationDate: 1782462013000, transactionDate: 1782462013000, operationAmount: 563.18, operationCurrency: '933', transactionAmount: 563.18, transactionCurrency: '933', operationSign: '-1' },
  { operationName: 'Капитализация по До востребования', operationDate: 1782831265000, transactionDate: 1782831265000, operationAmount: 0, operationCurrency: '933', transactionAmount: 0, transactionCurrency: '933', operationSign: '1' }
]
const cardOperations = [
  { operationName: 'Пополнение наличными в ПВН', operationPlace: 'OPLATA USLUG - NEO', operationDate: 1782462013000, transactionDate: 1782713840000, operationAmount: 563.18, operationCurrency: '933', transactionAmount: 563.18, transactionCurrency: '933', operationSign: '1' }
]

describe('Neobank entrypoint', () => {
  const preferences = { login: 'ivanov2026', password: 'fixture-password' }
  const fromDate = new Date('2026-06-01T00:00:00.000+03:00')
  const session = { token: 'fixture-session-token' }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')
  const setData = jest.fn()
  const saveData = jest.fn()
  const getData = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    Object.defineProperty(global, 'ZenMoney', { value: { getData, setData, saveData, isAccountSkipped, locale: '' }, configurable: true })
    isAccountSkipped.mockReturnValue(false)
    jest.mocked(api.login).mockResolvedValue(session)
    jest.mocked(api.fetchAccounts).mockResolvedValue({ overview, balances })
    jest.mocked(api.fetchTransactions).mockImplementation(async (_session, fetchParams) => fetchParams.kind === 'card' ? cardOperations : currentOperations)
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  // The `Дополнительный взнос` of 2026-05-18 is before `fromDate`: statements may return operations outside the interval.
  it('returns the accounts with their history from the start date and merges transfers between them', async () => {
    getData.mockReturnValue('0123abcd-4567-89ab-cdef-0123456789ab')

    expect(await scrape({ preferences, fromDate, isFirstRun: false, isInBackground: true })).toEqual({
      accounts: [
        { id: '4002222222222', type: AccountType.ccard, title: 'Visa Virtuon, BYN SV', instrument: 'BYN', syncIds: ['BY50AEBK3014R030022222222222', '4***********1234'], balance: 0 },
        { id: '200033333333', type: AccountType.checking, title: 'BYN Текущий счет', instrument: 'BYN', syncIds: ['BY30AEBK3014R030033333333333'], balance: 0 }
      ],
      transactions: [{
        hold: false,
        date: new Date('2026-06-26T08:20:13.000Z'),
        movements: [
          { id: null, account: { id: '200033333333' }, invoice: null, sum: -563.18, fee: 0 },
          { id: null, account: { id: '4002222222222' }, invoice: null, sum: 563.18, fee: 0 }
        ],
        merchant: null,
        comment: null
      }]
    })
    expect(jest.mocked(api.login).mock.calls).toEqual([[preferences, '0123abcd-4567-89ab-cdef-0123456789ab']])
    expect(jest.mocked(api.fetchTransactions).mock.calls).toEqual([
      [session, { kind: 'card', internalAccountId: '4002222222222', currencyCode: '933', accountType: '1' }, fromDate, undefined],
      [session, { kind: 'current', internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }, fromDate, undefined]
    ])
    expect([setData.mock.calls, ZenMoney.locale]).toEqual([[], 'ru'])
  })

  it('saves a new device identifier before logging in', async () => {
    getData.mockReturnValue(undefined)
    jest.mocked(api.login).mockImplementation(async () => {
      expect(saveData).toHaveBeenCalledTimes(1)
      return session
    })

    await scrape({ preferences, fromDate, isFirstRun: true, isInBackground: false })

    const deviceUdid = setData.mock.calls[0][1]
    expect(setData.mock.calls).toEqual([['deviceUdid', deviceUdid]])
    expect(deviceUdid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(jest.mocked(api.login).mock.calls).toEqual([[preferences, deviceUdid]])
  })

  // The transfer stays an expense of the current account when the card account is skipped.
  it('keeps skipped accounts without loading their history', async () => {
    getData.mockReturnValue('0123abcd-4567-89ab-cdef-0123456789ab')
    isAccountSkipped.mockImplementation((id: string) => id === '4002222222222')

    const result = await scrape({ preferences, fromDate, isFirstRun: false, isInBackground: true })

    expect(result.accounts.map(account => account.id)).toEqual(['4002222222222', '200033333333'])
    expect(result.transactions).toEqual([{
      hold: false,
      date: new Date('2026-06-26T08:20:13.000Z'),
      movements: [{ id: null, account: { id: '200033333333' }, invoice: null, sum: -563.18, fee: 0 }],
      merchant: null,
      comment: 'Выдача части на другой счет'
    }])
    expect(jest.mocked(api.fetchTransactions).mock.calls.map(([, fetchParams]) => fetchParams.internalAccountId)).toEqual(['200033333333'])
  })
})
