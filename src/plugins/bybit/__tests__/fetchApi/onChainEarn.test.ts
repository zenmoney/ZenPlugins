import fetchMock from 'fetch-mock'
import { fetchOnChainEarnOrder, fetchOnChainEarnPositions } from '../../fetchApi'

describe('Bybit On-Chain Earn requests', () => {
  const creds = { apiKey: 'key', apiSecret: 'secret', baseUrl: 'https://api.bybit.com' }

  beforeEach(() => {
    fetchMock.get('https://api.bybit.com/v5/market/time', { retCode: 0, time: Date.now() })
  })

  afterEach(() => { fetchMock.restore() })

  it('asks for the OnChain category and unwraps the position list', async () => {
    // GET /v5/earn/position?category=OnChain on api.bybit.com, 2026-12-19,
    // reduced to the envelope and the fields the plugin reads; identifiers and
    // the amount are replaced.
    fetchMock.get('https://api.bybit.com/v5/earn/position?category=OnChain', {
      retCode: 0,
      retMsg: '',
      result: {
        list: [{ coin: 'USDT', amount: '1500.0025', orderId: '11111111-2222-4333-8444-555555555555' }]
      }
    })

    await expect(fetchOnChainEarnPositions(creds)).resolves.toEqual([
      { coin: 'USDT', amount: 1500.0025, orderId: '11111111-2222-4333-8444-555555555555' }
    ])
  })

  it('accepts the empty position list of an account without On-Chain Earn positions', async () => {
    // GET /v5/earn/position?category=OnChain&coin=BTC on api.bybit.com,
    // 2026-12-19, for a coin with no position: the complete `result`. The
    // unfiltered request of an account with no position at all was not captured.
    fetchMock.get('https://api.bybit.com/v5/earn/position?category=OnChain', {
      retCode: 0,
      retMsg: '',
      result: { list: [] }
    })

    await expect(fetchOnChainEarnPositions(creds)).resolves.toEqual([])
  })

  it('requests an order by its ID, which Bybit requires for the OnChain category', async () => {
    // GET /v5/earn/order?category=OnChain&orderId=… on api.bybit.com,
    // 2026-12-19, reduced to the envelope and the fields the plugin reads; the
    // order ID and the amount are replaced, the timestamp is shifted.
    fetchMock.get('https://api.bybit.com/v5/earn/order?category=OnChain&orderId=11111111-2222-4333-8444-555555555555', {
      retCode: 0,
      retMsg: '',
      result: {
        list: [{
          coin: 'USDT',
          orderValue: '1500.0025',
          orderType: 'Stake',
          orderId: '11111111-2222-4333-8444-555555555555',
          status: 'Success',
          createdAt: '1797491775000'
        }],
        nextPageCursor: ''
      }
    })

    await expect(fetchOnChainEarnOrder(creds, '11111111-2222-4333-8444-555555555555')).resolves.toEqual([{
      id: '11111111-2222-4333-8444-555555555555',
      coin: 'USDT',
      amount: 1500.0025,
      type: 'Stake',
      date: new Date('2026-12-17T07:16:15.000Z')
    }])
  })
})
