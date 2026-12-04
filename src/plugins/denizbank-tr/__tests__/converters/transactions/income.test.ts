import { convertTransactions } from '../../../converters'
import type { Activity } from '../../../converters'

// Source: a build 71 stored sync result of 3 Nov 2026, containing these activities of 30 Sep 2026 in this order.
// The stored report masks raw activity values, so the case carries the fields the conversion reads with the values
// of the returned transactions. Transaction and deposit references are replaced with public-safe values.
describe('deposit interest', () => {
  it('combines interest with withholding without merging the separate principal credit', () => {
    const activities: Activity[] = [
      {
        id: 'deposit_withholding',
        date: new Date('2026-09-30T02:31:13+03:00'),
        amount: -0.55,
        currency: 'TRY',
        description: '1000-10000000-100 Matrah : 3.13 Gelir Vergisi Stopajı Aktarım'
      },
      {
        id: 'deposit_interest',
        date: new Date('2026-09-30T02:31:13+03:00'),
        amount: 3.13,
        currency: 'TRY',
        description: '1000-10000000-100 Anapara 2970.06 Faiz Tahakkuku Aktarım'
      },
      {
        id: 'deposit_principal',
        date: new Date('2026-09-30T02:31:13+03:00'),
        amount: 2970.06,
        currency: 'TRY',
        description: 'Temdit Edilmedi. 1000-10000000-100'
      }
    ]

    expect(convertTransactions(activities, { id: 'try_account' })).toEqual([
      {
        hold: false,
        date: new Date('2026-09-30T02:31:13+03:00'),
        movements: [
          {
            id: 'deposit_interest',
            account: { id: 'try_account' },
            sum: 3.13,
            fee: -0.55,
            invoice: null
          }
        ],
        merchant: null,
        comment: '1000-10000000-100 Anapara 2970.06 Faiz Tahakkuku Aktarım'
      },
      {
        hold: false,
        date: new Date('2026-09-30T02:31:13+03:00'),
        movements: [
          {
            id: 'deposit_principal',
            account: { id: 'try_account' },
            sum: 2970.06,
            fee: 0,
            invoice: null
          }
        ],
        merchant: null,
        comment: 'Temdit Edilmedi. 1000-10000000-100'
      }
    ])
  })
})
