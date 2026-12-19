import { AccountType } from '../../../../types/zenmoney'
import { createOnChainEarnAccount } from '../../converters'
import { parseOnChainEarnPosition } from '../../fetchApi'

describe('Bybit On-Chain Earn account', () => {
  it('values a held position in its own savings account', () => {
    // Complete `result.list` row of GET /v5/earn/position?category=OnChain on
    // api.bybit.com, captured from the live response on 2026-12-19 for a
    // flexible USDT product. Replaced for publication: `id`, `orderId`,
    // `amount` and `totalPnl`; `estimateInterestCalculationTime` is shifted by
    // the same offset as the timestamps of the order fixture. Every other
    // value, including the empty strings, is as returned.
    const position = {
      coin: 'USDT',
      productId: '25',
      amount: '1500.0025',
      totalPnl: '-0.0014',
      claimableYield: '0',
      id: '100001',
      status: 'Active',
      orderId: '11111111-2222-4333-8444-555555555555',
      estimateRedeemTime: '',
      estimateStakeTime: '',
      estimateInterestCalculationTime: '1797504520000',
      settlementTime: '',
      effectiveAmount: '',
      yesterdayYield: '',
      yesterdayYieldDate: '',
      autoReinvest: 'Disable',
      availableAmount: '',
      freezeDetails: []
    }

    expect(createOnChainEarnAccount([parseOnChainEarnPosition(position)], new Map([['USDT', 1]]))).toEqual({
      id: 'bybit_on_chain_earn',
      type: AccountType.investment,
      title: 'Bybit On-Chain Earn',
      instrument: 'USDT',
      balance: 1500.0025,
      savings: true,
      syncIds: ['bybit_on_chain_earn']
    })
  })

  it('[model] keeps the account at zero when no position is held', () => {
    // Invariant: an empty position list still yields the account, so that its
    // balance can return to zero after a full redemption.
    expect(createOnChainEarnAccount([], new Map([['USDT', 1]]))).toEqual({
      id: 'bybit_on_chain_earn',
      type: AccountType.investment,
      title: 'Bybit On-Chain Earn',
      instrument: 'USDT',
      balance: 0,
      savings: true,
      syncIds: ['bybit_on_chain_earn']
    })
  })
})
