import { InvalidPreferencesError } from '../../../../errors'
import { EarnTransfer, OnChainEarnPosition } from '../../models'

const mockFetchOnChainEarnOrder = jest.fn()

jest.mock('../../fetchApi', () => ({
  fetchOnChainEarnOrder: mockFetchOnChainEarnOrder
}))

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { fetchOnChainEarnTransfers, parseOnChainEarnTransferAccount } = require('../../api') as typeof import('../../api')

describe('Bybit On-Chain Earn orders of the held positions', () => {
  const creds = { apiKey: 'key', apiSecret: 'secret', baseUrl: 'https://api.bybit.com' }
  const fromDate = new Date('2026-12-05T00:00:00.000Z')
  const toDate = new Date('2026-12-19T12:00:00.000Z')
  const stake = (id: string, date: Date): EarnTransfer => ({ id, coin: 'USDT', amount: 10, type: 'Stake', date })
  const orders: Record<string, EarnTransfer> = {
    before: stake('before', new Date(fromDate.getTime() - 1)),
    first: stake('first', fromDate),
    last: stake('last', toDate),
    after: stake('after', new Date(toDate.getTime() + 1))
  }
  const positions: OnChainEarnPosition[] = Object.keys(orders).map(orderId => ({ coin: 'USDT', amount: 10, orderId }))

  beforeEach(() => {
    mockFetchOnChainEarnOrder.mockReset()
    mockFetchOnChainEarnOrder.mockImplementation(async (_creds: unknown, orderId: string) => [orders[orderId]])
  })

  it('[model] reads the order of every position and keeps those inside the requested interval', async () => {
    // Invariant: the order is requested by ID, so the requested interval is
    // applied locally and includes both of its boundaries.
    await expect(fetchOnChainEarnTransfers(creds, positions, fromDate, toDate)).resolves.toEqual([orders.first, orders.last])
    expect(mockFetchOnChainEarnOrder.mock.calls).toEqual([
      [creds, 'before'],
      [creds, 'first'],
      [creds, 'last'],
      [creds, 'after']
    ])
  })

  it('[model] applies no upper bound when the interval has no end', async () => {
    // Invariant: a nullish `toDate` is not replaced with the device clock.
    await expect(fetchOnChainEarnTransfers(creds, positions, fromDate, undefined)).resolves.toEqual([orders.first, orders.last, orders.after])
  })
})

describe('Bybit On-Chain Earn source wallet preference', () => {
  it('[model] defaults to Funding and rejects a value the settings cannot produce', () => {
    // Invariant: a preference saved before this setting existed means Funding;
    // an unsupported value is a settings error, not a silent fallback.
    expect(parseOnChainEarnTransferAccount(undefined)).toBe('funding')
    expect(parseOnChainEarnTransferAccount('funding')).toBe('funding')
    expect(parseOnChainEarnTransferAccount('unified')).toBe('unified')
    expect(() => parseOnChainEarnTransferAccount('earn')).toThrow(InvalidPreferencesError)
  })
})
