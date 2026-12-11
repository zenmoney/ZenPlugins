import { assertCashbackPayload } from '../../../common/cashback/validate'
import type { PluginCashbacksPayload } from '../../../types/cashback'
import { AccountType } from '../../../types/zenmoney'
import type { AccountOrCard, ScrapeFunc, Transaction } from '../../../types/zenmoney'
import { getOptArray } from '../../../types/get'
import products from './converters/iskra-products-164442.json'

jest.mock('../api', () => ({ fetchAccounts: jest.fn(), fetchTransactions: jest.fn(), login: jest.fn() }))
jest.mock('../loyalty', () => ({ loadLoyalty: jest.fn() }))

const { scrape } = jest.requireActual<{ scrape: ScrapeFunc<{ includeCashbackHistory?: boolean }> }>('..')
const { loadLoyalty } = jest.requireMock<jest.Mocked<typeof import('../loyalty')>>('../loyalty')
const { fetchAccounts, fetchTransactions, login } = jest.requireMock<{
  fetchAccounts: jest.Mock<Promise<{ cards: unknown[], checkingAccounts: unknown[], deposits: unknown[] }>>
  fetchTransactions: jest.Mock<Promise<unknown[]>>
  login: jest.Mock<Promise<string>>
}>('../api')

describe('[model] Iskra loyalty synchronization', () => {
  const originalZenMoney = global.ZenMoney
  const fromDate = new Date('2026-12-01T00:00:00+03:00')
  const toDate = new Date('2026-12-31T23:59:59+03:00')
  const interval = { fromDate, toDate, isFirstRun: false, isInBackground: true }

  beforeEach(() => {
    jest.resetAllMocks()
    global.ZenMoney = { isAccountSkipped: () => false } as unknown as typeof ZenMoney
    jest.mocked(login).mockResolvedValue('token')
    const cards = getOptArray(products, '[0].records[0].cards') ?? []
    jest.mocked(fetchAccounts).mockResolvedValue({ cards, checkingAccounts: [], deposits: [] })
    jest.mocked(fetchTransactions).mockResolvedValue([])
  })

  afterEach(() => {
    global.ZenMoney = originalZenMoney
  })

  it('defaults to loading history and keeps the bonus account and categories when history is disabled', async () => {
    // The mocked loyalty module returns domain data. This test covers the scrape boundary.
    const cashbacks: PluginCashbacksPayload = {
      schemaVersion: 1,
      cashbacks: [{
        content: { type: 'structured', title: 'Example category' },
        reward: { type: 'percent', value: '1', unit: 'PERCENT' },
        period: { type: 'month', from: '2026-12-01', to: '2026-12-31' },
        status: 'selected',
        bindings: [{ type: 'account', externalId: '612' }],
        scope: { type: 'category', category: { title: 'Example category' } }
      }]
    }
    const bonusAccount: AccountOrCard = { id: 'bonus-account', title: 'Бонусный счёт', type: AccountType.checking, instrument: 'BYN', syncIds: ['bonus-account'], balance: 1 }
    const transaction: Transaction = {
      date: fromDate,
      movements: [{ id: 'bonus-transaction', account: { id: bonusAccount.id }, invoice: null, sum: 1, fee: 0 }],
      merchant: null,
      comment: null,
      hold: false
    }
    jest.mocked(loadLoyalty)
      .mockResolvedValueOnce({ cashbacks, account: bonusAccount, transactions: [transaction] })
      .mockResolvedValueOnce({ cashbacks, account: bonusAccount, transactions: [] })
    const on = await scrape({ ...interval, preferences: {} })
    const off = await scrape({ ...interval, preferences: { includeCashbackHistory: false } })

    expect(jest.mocked(loadLoyalty).mock.calls.map(args => args.slice(3))).toEqual([
      [true, fromDate, toDate],
      [false, fromDate, toDate]
    ])
    assertCashbackPayload(off.cashbacks)
    assertCashbackPayload(on.cashbacks)
    expect(off.cashbacks).toEqual(cashbacks)
    expect(off.accounts).toContainEqual(bonusAccount)
    expect(on).toEqual({ ...off, transactions: [transaction] })
    expect(ZenMoney.locale).toBe('ru')
  })

  it('propagates a failed loyalty load so a partial synchronization cannot succeed', async () => {
    // A transport failure must survive the scrape boundary unchanged.
    const failure = new Error('Connection lost')
    jest.mocked(loadLoyalty).mockRejectedValueOnce(failure)
    await expect(scrape({ ...interval, preferences: {} })).rejects.toBe(failure)
  })
})
