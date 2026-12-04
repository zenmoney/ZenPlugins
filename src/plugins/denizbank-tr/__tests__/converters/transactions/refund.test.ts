import { convertTransaction } from '../../../converters'
import { Account } from '../../../../../types/zenmoney'

// Card refunds as returned by a stored sync result of 3 Nov 2026. A stored report masks the raw activity values, so
// each case carries the fields the conversion reads with the values of the returned transaction. Card digits are
// replaced, other values are as observed.
describe('card refund', () => {
  const account: Pick<Account, 'id'> = { id: 'try_account' }

  it('takes the merchant, the city and the country from the description', () => {
    const activity = {
      id: 'trendyol_refund',
      date: new Date('2026-10-28T01:08:16+03:00'),
      amount: 2182.49,
      currency: 'TRY',
      description: '529545******1111-158137-TRENDYOL-İstanbul-TR'
    }

    expect(convertTransaction(activity, account)).toEqual({
      hold: false,
      date: new Date('2026-10-28T01:08:16+03:00'),
      movements: [
        {
          id: 'trendyol_refund',
          account: { id: 'try_account' },
          sum: 2182.49,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'TRENDYOL', city: 'İstanbul', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  it('keeps a name of 25 characters', () => {
    const activity = {
      id: 'migros_refund',
      date: new Date('2026-10-29T22:25:04+03:00'),
      amount: 160.26,
      currency: 'TRY',
      description: '529545******1111-730684-MONEYPAYMIGR/MIGROS HEMEN-İSTANBUL-TR'
    }

    expect(convertTransaction(activity, account)).toEqual({
      hold: false,
      date: new Date('2026-10-29T22:25:04+03:00'),
      movements: [
        {
          id: 'migros_refund',
          account: { id: 'try_account' },
          sum: 160.26,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'MONEYPAYMIGR/MIGROS HEMEN', city: 'İSTANBUL', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })
})
