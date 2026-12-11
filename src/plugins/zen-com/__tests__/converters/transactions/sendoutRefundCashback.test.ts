import { convertTransactions } from '../../../converters'
import { accounts, accountId } from '../../../__fixtures__/conversion'

const owner = (direction: string): unknown => ({
  name: 'Test User',
  addressLine1: null,
  addressLine2: null,
  accounts: [{ id: accountId, number: 'LT733130000000000002', bic: 'BZENLT22', direction }],
  card: null,
  merchantDetails: null
})

const entry = (id: string, type: string, subtype: string, amount: string, title: string, party: string, mcc: string | null, direction = 'HTD_CREDIT'): unknown => ({
  id,
  transaction: {
    original: { amount, currency: 'EUR' },
    settlement: { amount, currency: 'EUR' },
    settlementEur: { amount, currency: 'EUR' },
    exchangeRate: null,
    fee: { amount: { amount: '0.00', currency: 'EUR' }, chargeType: null },
    transactionType: type,
    transactionSubtype: subtype,
    status: 'HTS_ACCEPTED',
    title,
    subTitle: null,
    createdAt: '2026-11-17T14:46:40Z',
    owner: owner(direction),
    party: { name: party, addressLine1: null, addressLine2: null, account: null, card: null },
    terminal: mcc === null ? null : { mcc },
    reasonCode: null,
    reasonDescription: null,
    externalTransactionUrl: null,
    externalTransactionId: null,
    additionalInfo: null
  },
  hasAttachment: false,
  tagMap: {}
})

describe('ZEN.COM incoming sendout, refund and cashback', () => {
  it('converts an incoming ZEN Pay sendout (crypto exchange top-up) to income', () => {
    const id = '00000000-0000-4000-8000-0000000000a1'
    expect(convertTransactions([entry(id, 'HTP_SENDOUT', 'HST_ZEN_PAY', '6502.76', 'BYBIT.COM, order id: 1', 'UAB ZEN.COM', null)], accounts(), new Set([accountId]))).toEqual([{
      date: new Date('2026-11-17T14:46:40Z'),
      hold: false,
      movements: [{ id: `${id}:${accountId}`, account: { id: accountId }, sum: 6502.76, invoice: null, fee: 0 }],
      merchant: { title: 'UAB ZEN.COM', city: null, country: null, mcc: null, location: null },
      comment: 'BYBIT.COM, order id: 1'
    }])
  })

  it('converts a card refund to income with the merchant kept', () => {
    const id = '00000000-0000-4000-8000-0000000000a2'
    expect(convertTransactions([entry(id, 'HTP_REFUND', 'HST_CARD', '41.61', 'CASTRO refund', '-CASTRO', '5621')], accounts(), new Set([accountId]))).toEqual([{
      date: new Date('2026-11-17T14:46:40Z'),
      hold: false,
      movements: [{ id: `${id}:${accountId}`, account: { id: accountId }, sum: 41.61, invoice: null, fee: 0 }],
      merchant: { title: '-CASTRO', city: null, country: null, mcc: 5621, location: null },
      comment: 'CASTRO refund'
    }])
  })

  it('converts a loyalty cashback to income', () => {
    const id = '00000000-0000-4000-8000-0000000000a3'
    expect(convertTransactions([entry(id, 'HTP_CASHBACK', 'HST_LOYALTY_PROGRAM', '14.36', 'Reward Zone Moneyback', 'UAB ZEN.COM', null)], accounts(), new Set([accountId]))).toEqual([{
      date: new Date('2026-11-17T14:46:40Z'),
      hold: false,
      movements: [{ id: `${id}:${accountId}`, account: { id: accountId }, sum: 14.36, invoice: null, fee: 0 }],
      merchant: { title: 'UAB ZEN.COM', city: null, country: null, mcc: null, location: null },
      comment: 'Reward Zone Moneyback'
    }])
  })
})
