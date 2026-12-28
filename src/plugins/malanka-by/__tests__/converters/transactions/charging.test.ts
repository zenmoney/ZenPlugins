import { formatChargingPeriod } from '../../../../../common/evCharging'
import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
// Comments show the time of the device, so the expected period is formatted in the zone of the test run.
describe('charging', () => {
  const accountId = 'malanka-by:e65dcbf4-d9fd-4ea3-aeea-860bef8a6300'

  // The city field may hold only the station owner, and the address goes to the street field.
  it('imports a discounted session paid from the wallet as an expense at the station', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '3f9a7c2e-5b1d-4e8f-a6c4-2d0b9e7f1a35',
        paymentType: 4,
        paymentVariant: 1,
        amount: 2028,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d',
        paymentSessionId: null,
        debit: false,
        time: '2026-11-10T12:46:55.092865Z',
        number: 1001,
        reason: null,
        adjustmentTime: '2026-11-10T12:46:55.092865Z',
        adjustmentAmount: null
      }],
      chargingSessions: [{
        locationName: 'АЗС №20 (РУП "Белоруснефть-Гомельоблнефтепродукт")',
        street: 'АЗС №20, г. Гомель, ул. Хатаевича',
        house: '40',
        city: '(РУП "Белоруснефть-Гомельоблнефтепродукт")',
        startTime: '2026-11-10T11:59:48.782364Z',
        energy: 29.84,
        bill: 2028,
        discount: 150,
        discountSubscription: 0,
        paymentId: '3f9a7c2e-5b1d-4e8f-a6c4-2d0b9e7f1a35',
        spentTime: 2826,
        paymentNumber: 1001,
        paymentTime: '2026-11-10T12:46:55.092865Z',
        logoId: null,
        deviceNumber: 300005313135,
        codeByProtocol: 3,
        connectorType: 'GBT',
        connectorAmperageType: 'DC',
        parkingExitCode: null,
        parkingExitType: null
      }]
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-11-10T12:46:55.092Z'),
      movements: [{ id: '3f9a7c2e-5b1d-4e8f-a6c4-2d0b9e7f1a35', account: { id: accountId }, invoice: null, sum: -20.28, fee: 0 }],
      merchant: { title: 'Malanka', city: 'Гомель', country: null, mcc: null, location: null },
      comment: `Зарядка · 29.84 кВт·ч по 0.73 BYN/кВт·ч · Скидка 1.50 BYN · 47 мин · ${formatChargingPeriod(new Date('2026-11-10T11:59:00Z'), new Date('2026-11-10T12:46:00Z'))} · станция №300005313135 · АЗС №20 (РУП "Белоруснефть-Гомельоблнефтепродукт") · АЗС №20, г. Гомель, ул. Хатаевича, 40 · GBT DC`
    }])
  })

  it('keeps the city without the station owner and does not repeat the address from the station name', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '8b1c2d3e-4f5a-4b6c-9d7e-0f1a2b3c4d5e',
        paymentType: 4,
        paymentVariant: 1,
        amount: 243,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
        paymentSessionId: null,
        debit: false,
        time: '2026-05-17T08:36:30.490707Z',
        number: 1002,
        reason: null,
        adjustmentTime: '2026-05-17T08:36:30.490707Z',
        adjustmentAmount: null
      }],
      chargingSessions: [{
        locationName: 'пл. Ленина, 1 (РУП "Белоруснефть-Гомельоблнефтепродукт")',
        street: 'пл. Ленина',
        house: '1 ',
        city: 'г. Гомель, (РУП "Белоруснефть-Гомельоблнефтепродукт")',
        startTime: '2026-05-17T07:22:57.093823Z',
        energy: 4.41,
        bill: 243,
        discount: 0,
        discountSubscription: 0,
        paymentId: '8b1c2d3e-4f5a-4b6c-9d7e-0f1a2b3c4d5e',
        spentTime: 4413,
        paymentNumber: 1002,
        paymentTime: '2026-05-17T08:36:30.490707Z',
        logoId: null,
        deviceNumber: 300008312323,
        codeByProtocol: 1,
        connectorType: 'Пистолет Type2',
        connectorAmperageType: 'AC',
        parkingExitCode: null,
        parkingExitType: null
      }]
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-05-17T08:36:30.490Z'),
      movements: [{ id: '8b1c2d3e-4f5a-4b6c-9d7e-0f1a2b3c4d5e', account: { id: accountId }, invoice: null, sum: -2.43, fee: 0 }],
      merchant: { title: 'Malanka', city: 'Гомель', country: null, mcc: null, location: null },
      comment: `Зарядка · 4.41 кВт·ч по 0.55 BYN/кВт·ч · 1 ч 14 мин · ${formatChargingPeriod(new Date('2026-05-17T07:22:00Z'), new Date('2026-05-17T08:36:00Z'))} · станция №300008312323 · пл. Ленина, 1 (РУП "Белоруснефть-Гомельоблнефтепродукт") · Пистолет Type2 AC`
    }])
  })

  // Zenmoney rejects a transaction with a zero sum.
  it('skips an interrupted session that cost nothing', () => {
    expect(convertTransactions({
      paymentTypes: { 0: 'UNDEFINED', 1: 'CARD_CHECK_DEBIT', 2: 'CARD_CHECK_REFUND', 3: 'BALANCE_TOP_UP', 4: 'PAY_SESSION', 5: 'PRE_AUTHORIZE', 6: 'CAPTURE', 7: 'VOID', 8: 'BALANCE_ADJUSTMENT', 9: 'BALANCE_CORPORATE_TO_USER', 10: 'BALANCE_USER_TO_CORPORATE', 11: 'PAY_CERTIFICATE', 12: 'PAY_RESERVATION', 13: 'PAY_SUBSCRIPTION', 14: 'BALANCE_TOP_UP_CERTIFICATE', 15: 'BALANCE_TOP_UP_OPLATI', 16: 'BALANCE_REFUND_OPLATI', 17: 'CANCEL_RESERVATION', 18: 'DOWNTIME_FINE', 19: 'CANCEL_DOWNTIME_FINE', 20: 'LEGACY_BALANCE_TRANSFER' },
      paymentVariants: { 1: 'BALANCE', 2: 'DIRECT', 3: 'SUBSCRIPTION', 4: 'BANK_TRANSFER', 5: 'BANK_CARD' },
      payments: [{
        id: '6e2b9d4a-1c3f-4e5d-9a7b-8c0d1e2f3a4b',
        paymentType: 4,
        paymentVariant: 1,
        amount: 0,
        userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
        sessionId: '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a',
        paymentSessionId: null,
        debit: false,
        time: '2026-09-07T06:10:53.296448Z',
        number: 1003,
        reason: null,
        adjustmentTime: '2026-09-07T06:10:53.296448Z',
        adjustmentAmount: null
      }],
      chargingSessions: [{
        locationName: 'ул. Свиридова, 99 (Promservice)',
        street: 'Свиридова',
        house: '99',
        city: 'Гомель',
        startTime: '2026-09-07T06:10:43.643737Z',
        energy: 0,
        bill: 0,
        discount: 0,
        discountSubscription: 0,
        paymentId: '6e2b9d4a-1c3f-4e5d-9a7b-8c0d1e2f3a4b',
        spentTime: 9,
        paymentNumber: 1003,
        paymentTime: '2026-09-07T06:10:53.296448Z',
        logoId: null,
        deviceNumber: 300089312739,
        codeByProtocol: 2,
        connectorType: 'GBT',
        connectorAmperageType: 'DC',
        parkingExitCode: null,
        parkingExitType: null
      }]
    }, accountId)).toEqual([])
  })
})
