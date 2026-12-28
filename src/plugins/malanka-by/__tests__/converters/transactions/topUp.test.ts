import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('top-up', () => {
  const accountId = 'malanka-by:e65dcbf4-d9fd-4ea3-aeea-860bef8a6300'

  it('imports a top-up as a transfer from an unknown account', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: 'a1c5e2f0-6b1d-4c39-9d0e-3f5b7a1d2c40',
        paymentType: 3,
        paymentVariant: 1,
        amount: 20000,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: null,
        paymentSessionId: null,
        debit: true,
        time: '2026-10-21T05:52:17.067533Z',
        number: 1004,
        reason: null,
        adjustmentTime: null,
        adjustmentAmount: null
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-10-21T05:52:17.067Z'),
      movements: [{ id: 'a1c5e2f0-6b1d-4c39-9d0e-3f5b7a1d2c40', account: { id: accountId }, invoice: null, sum: 200, fee: 0 }, { id: null, account: { type: null, instrument: 'BYN', company: null, syncIds: null }, invoice: null, sum: -200, fee: 0 }],
      merchant: null,
      comment: 'Пополнение баланса'
    }])
  })

  it('imports an applied certificate without repeating its reason', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '0d7f3c1b-2a4e-4f6a-8b9c-5e1d2f3a4b5c',
        paymentType: 14,
        paymentVariant: 1,
        amount: 2000,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: null,
        paymentSessionId: null,
        debit: true,
        time: '2026-09-16T06:47:01.798558Z',
        number: 1005,
        reason: 'Certificate',
        adjustmentTime: null,
        adjustmentAmount: null
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-09-16T06:47:01.798Z'),
      movements: [{ id: '0d7f3c1b-2a4e-4f6a-8b9c-5e1d2f3a4b5c', account: { id: accountId }, invoice: null, sum: 20, fee: 0 }],
      merchant: { title: 'Malanka', city: null, country: null, mcc: null, location: null },
      comment: 'Применение сертификата'
    }])
  })
})
