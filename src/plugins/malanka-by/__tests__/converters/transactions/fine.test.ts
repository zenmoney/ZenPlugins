import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('downtime fine', () => {
  const accountId = 'malanka-by:e65dcbf4-d9fd-4ea3-aeea-860bef8a6300'

  it('imports a connector downtime fine of a session as an expense', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
        paymentType: 18,
        paymentVariant: 1,
        amount: 600,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: '7c8d9e0f-1a2b-4c3d-9e4f-5a6b7c8d9e0f',
        paymentSessionId: null,
        debit: false,
        time: '2026-08-16T11:12:49.572180Z',
        number: 1006,
        reason: null,
        adjustmentTime: null,
        adjustmentAmount: null
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-08-16T11:12:49.572Z'),
      movements: [{ id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', account: { id: accountId }, invoice: null, sum: -6, fee: 0 }],
      merchant: { title: 'Malanka', city: null, country: null, mcc: null, location: null },
      comment: 'Оплата за использование коннектора'
    }])
  })

  it('imports the cancelled fine as a refund with its reason', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
        paymentType: 19,
        paymentVariant: 1,
        amount: 600,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: null,
        paymentSessionId: null,
        debit: true,
        time: '2026-08-16T11:18:23.453284Z',
        number: null,
        reason: 'Зависание статуса коннектора',
        adjustmentTime: null,
        adjustmentAmount: null
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-08-16T11:18:23.453Z'),
      movements: [{ id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e', account: { id: accountId }, invoice: null, sum: 6, fee: 0 }],
      merchant: { title: 'Malanka', city: null, country: null, mcc: null, location: null },
      comment: 'Отмена штрафа за простой · Зависание статуса коннектора'
    }])
  })
})
