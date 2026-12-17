export {}

const mockFetchTransactions = jest.fn()
jest.mock('../api', () => ({
  login: jest.fn(),
  fetchAccounts: jest.fn(),
  fetchTransactions: (...args: unknown[]) => mockFetchTransactions(...args)
}))
jest.mock('../converters', () => ({
  convertAccounts: () => [
    { account: { id: 'one' }, mainProduct: { id: 'one' }, products: [{ id: 'linked' }] },
    { account: { id: 'skipped' }, mainProduct: { id: 'skipped' }, products: [] },
    { account: { id: 'two' }, mainProduct: { id: 'two' }, products: [] }
  ]
}))
const { scrape }: { scrape: (args: object) => Promise<unknown> } = jest.requireActual('../index')

it('[model] finishes each statement before changing the account filter', async () => {
  // A session must never have two active statement filters, even for products linked to one account.
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'ZenMoney')
  const host = { getData: () => ({}), setData: jest.fn(), saveData: jest.fn(), isAccountSkipped: (id: string) => id === 'skipped' }
  Object.defineProperty(globalThis, 'ZenMoney', { configurable: true, value: host })
  const requested: string[] = []
  let busy = false
  mockFetchTransactions.mockImplementation(async (_auth, product: { id: string }) => {
    expect(busy).toBe(false)
    busy = true
    requested.push(product.id)
    await Promise.resolve()
    busy = false
    return []
  })
  try {
    await expect(scrape({ fromDate: new Date(0) })).resolves.toEqual({ accounts: [{ id: 'one' }, { id: 'skipped' }, { id: 'two' }], transactions: [] })
    expect(requested).toEqual(['one', 'linked', 'two'])
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'ZenMoney')
    else Object.defineProperty(globalThis, 'ZenMoney', previous)
  }
})
