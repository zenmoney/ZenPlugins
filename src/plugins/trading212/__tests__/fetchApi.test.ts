import { InvalidLoginOrPasswordError, InvalidPreferencesError, TemporaryError } from '../../../errors'
import { Preferences } from '../models'

const mockFetchJson = jest.fn()

jest.mock('../../../common/network', () => ({ fetchJson: mockFetchJson }))

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { fetchAccountSummary } = require('../fetchApi') as typeof import('../fetchApi')

const preferences: Preferences = {
  apiKey: 'test-key',
  apiSecret: 'test-secret',
  roundUpTransactions: false,
  investCashback: false
}

const response = (status: number, body: unknown): {
  ok: boolean
  status: number
  statusText: string
  url: string
  headers: Record<string, string>
  body: unknown
} => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: '',
  url: 'https://live.trading212.com/api/v0/equity/account/summary',
  headers: {},
  body
})

describe('fetchAccountSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('parses empty 401 responses and reports invalid credentials', async () => {
    mockFetchJson.mockResolvedValue(response(401, undefined))

    await expect(fetchAccountSummary(preferences)).rejects.toBeInstanceOf(InvalidLoginOrPasswordError)

    const options = mockFetchJson.mock.calls[0][1]
    expect(options.parse('\n')).toBeUndefined()
    expect(options.parse('{"id":12345,"currency":"EUR"}')).toEqual({ id: 12345, currency: 'EUR' })
  })

  it('reports missing API key permissions on 403', async () => {
    mockFetchJson.mockResolvedValue(response(403, ''))

    const error = await fetchAccountSummary(preferences).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InvalidPreferencesError)
    expect(error).toMatchObject({
      message: 'Trading212 API key is missing required permissions. Enable "Account data" and all "History" permissions for the API key.'
    })
  })

  it('reports rate limiting as a temporary error on 429', async () => {
    mockFetchJson.mockResolvedValue(response(429, ''))

    const error = await fetchAccountSummary(preferences).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TemporaryError)
    expect(error).toMatchObject({
      message: 'Too many requests, try again later'
    })
  })

  it('returns the account summary body on success', async () => {
    const summary = {
      id: 12345,
      currency: 'EUR',
      totalValue: 1000.5,
      cash: { availableToTrade: 100, reservedForOrders: 0, inPies: 50 },
      investments: { currentValue: 800.5, totalCost: 900, realizedProfitLoss: 0, unrealizedProfitLoss: 100.5 }
    }
    mockFetchJson.mockResolvedValue(response(200, summary))

    await expect(fetchAccountSummary(preferences)).resolves.toEqual(summary)
  })
})
