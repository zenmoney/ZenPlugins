import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('reservation', () => {
  const accountId = 'malanka-by:e65dcbf4-d9fd-4ea3-aeea-860bef8a6300'

  it('imports a paid connector reservation as an expense', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
        paymentType: 12,
        paymentVariant: 1,
        amount: 210,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: null,
        paymentSessionId: null,
        debit: false,
        time: '2026-07-03T06:07:17.884404Z',
        number: 1007,
        reason: null,
        adjustmentTime: null,
        adjustmentAmount: null
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-07-03T06:07:17.884Z'),
      movements: [{ id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a', account: { id: accountId }, invoice: null, sum: -2.1, fee: 0 }],
      merchant: { title: 'Malanka', city: null, country: null, mcc: null, location: null },
      comment: 'Оплата резервирования'
    }])
  })
})
