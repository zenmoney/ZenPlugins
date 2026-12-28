const convertAccounts = jest.fn()
jest.mock('../converters', () => ({ convertAccounts }))
jest.mock('../api', () => ({ login: jest.fn(), fetchAccounts: jest.fn() }))
const { scrape } = jest.requireActual<{
  scrape: (args: { preferences: object, fromDate: Date, toDate: Date }) => Promise<unknown>
}>('../index')

it('[model] keeps the primary account identifier when a secondary card identifier is absent', async () => {
  // Report 287255, build 169. The host rejects a null secondary syncId even for a skipped account.
  // This is the domain result after conversion. The original product payload was cut off.
  convertAccounts.mockReturnValueOnce([{
    account: {
      id: 'card-account',
      type: 'ccard',
      title: 'Картка Sense',
      instrument: 'UAH',
      syncIds: ['UA-primary', null],
      savings: false,
      available: 2000.09,
      creditLimit: 0,
      totalAmountDue: 0,
      gracePeriodEndDate: new Date('2027-01-16T21:00:00Z')
    }
  }])
  const original = global.ZenMoney
  global.ZenMoney = {
    getData: (key: string) => key === 'auth' ? {} : null,
    isAccountSkipped: () => true
  } as unknown as typeof ZenMoney
  try {
    expect(await scrape({
      preferences: {},
      fromDate: new Date('2026-12-01T00:00:00Z'),
      toDate: new Date('2026-12-24T00:00:00Z')
    })).toEqual({
      accounts: [{
        id: 'card-account',
        type: 'ccard',
        title: 'Картка Sense',
        instrument: 'UAH',
        syncIds: ['UA-primary'],
        savings: false,
        available: 2000.09,
        creditLimit: 0,
        totalAmountDue: 0,
        gracePeriodEndDate: new Date('2027-01-16T21:00:00Z')
      }],
      transactions: []
    })
  } finally {
    global.ZenMoney = original
  }
})

export {}
