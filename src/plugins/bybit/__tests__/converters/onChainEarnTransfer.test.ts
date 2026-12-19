import { convertOnChainEarnTransfers } from '../../converters'
import { parseEarnTransfer } from '../../fetchApi'

describe('Bybit On-Chain Earn subscription', () => {
  it('moves the staked amount from the chosen wallet into On-Chain Earn', () => {
    // Complete `result.list` row of GET /v5/earn/order?category=OnChain&orderId=…
    // on api.bybit.com, captured from the live response on 2026-12-19. The
    // subscription was paid from the Unified wallet, which the record itself
    // does not say. Replaced for publication: `orderId` and `orderValue`;
    // `createdAt` and `updatedAt` are shifted by one constant offset. Every
    // other value, including the empty strings, is as returned.
    const order = {
      coin: 'USDT',
      orderValue: '1500.0025',
      orderType: 'Stake',
      orderId: '11111111-2222-4333-8444-555555555555',
      orderLinkId: '',
      status: 'Success',
      createdAt: '1797491775000',
      productId: '25',
      updatedAt: '1797495136000',
      swapOrderValue: '',
      estimateRedeemTime: '',
      estimateStakeTime: ''
    }
    const transfer = parseEarnTransfer(order)

    expect(convertOnChainEarnTransfers(transfer == null ? [] : [transfer], 'unified', new Set(['USDT']))).toEqual([{
      hold: false,
      date: new Date('2026-12-17T07:16:15.000Z'),
      movements: [
        {
          id: 'bybit_on_chain_earn_11111111-2222-4333-8444-555555555555_source',
          account: { id: 'bybit_unified' },
          invoice: null,
          sum: -1500.0025,
          fee: 0
        },
        {
          id: 'bybit_on_chain_earn_11111111-2222-4333-8444-555555555555_earn',
          account: { id: 'bybit_on_chain_earn' },
          invoice: null,
          sum: 1500.0025,
          fee: 0
        }
      ],
      merchant: null,
      comment: 'Bybit On-Chain Earn stake: 1500.0025 USDT'
    }])
  })
})
