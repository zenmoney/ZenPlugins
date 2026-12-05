import { AccountType } from '../../../types/zenmoney'

const mockFetchBlockNoByTime = jest.fn()
const mockScrapeBnb = jest.fn()
const mockScrapeTokens = jest.fn()
jest.mock('../common', () => ({ fetchBlockNoByTime: mockFetchBlockNoByTime }))
jest.mock('../bnb', () => ({ scrape: mockScrapeBnb }))
jest.mock('../tokens', () => ({ scrape: mockScrapeTokens }))

// Zenmoney has no BNB instrument: a native BNB account fails the whole
// synchronization, so the entrypoint must return token data only. Domain
// objects stand in for both sources; no provider data is converted here.
describe('[model] BSC entrypoint', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { scrape } = require('../index') as typeof import('../index')

  it('returns token accounts and transactions without native BNB', async () => {
    const tokens = {
      accounts: [{ id: 'model-usdt', type: AccountType.checking, title: 'USDT', instrument: 'USDT', balance: 10, syncIds: ['model-usdt'] }],
      transactions: []
    }
    mockFetchBlockNoByTime.mockResolvedValueOnce(100).mockResolvedValueOnce(200)
    mockScrapeTokens.mockResolvedValue(tokens)
    mockScrapeBnb.mockResolvedValue({
      accounts: [{ id: 'model-bnb', type: AccountType.checking, title: 'BNB', instrument: 'bnb', balance: 1, syncIds: ['model-bnb'] }],
      transactions: []
    })

    const result = await scrape({
      preferences: { apiKey: 'MODEL_KEY', account: 'model-usdt' },
      fromDate: new Date('2026-01-01T00:00:00Z'),
      toDate: new Date('2026-02-01T00:00:00Z'),
      isFirstRun: false,
      isInBackground: false
    })

    expect(result).toEqual(tokens)
    expect(mockScrapeTokens).toHaveBeenCalledWith({
      preferences: { apiKey: 'MODEL_KEY', account: 'model-usdt' },
      startBlock: 100,
      endBlock: 200,
      isFirstRun: false,
      isInBackground: false
    })
    expect(mockScrapeBnb).not.toHaveBeenCalled()
  })
})
