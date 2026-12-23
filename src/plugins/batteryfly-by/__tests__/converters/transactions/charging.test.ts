import { formatChargingPeriod } from '../../../../../common/evCharging'
import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
// Comments show the time of the device, so the expected period is formatted in the zone of the test run.
describe('charging', () => {
  const accountId = 'batteryfly-by:5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91'

  it('imports a session paid from the wallet with its details', () => {
    expect(convertTransactions([{
      id: 910006,
      type: 'ACCOUNT_PAYMENT',
      subtype: 'WITHDRAW',
      amount: 40.85,
      balanceAmount: -40.85,
      accountBefore: 50,
      accountAfter: 9.15,
      created: '2026-07-03T10:53:12.977467Z',
      transactionId: 520001,
      invoiceTopUpExists: false,
      topUpSource: 'ADMIN_MANUAL_PAYMENT'
    }], [{
      id: 520001,
      connectorId: 2260,
      chargeStationId: 1467,
      businessStationId: '433',
      stationName: 'Натуралистов 3, Минск ("Луч")',
      connectorType: 'GB/T',
      duration: 45,
      finalAmount: 62.84,
      initPrice: 0,
      finalPrice: 40.85,
      startTime: '2026-07-03T10:07:19.408041Z',
      stopTime: '2026-07-03T10:53:12.971238Z',
      status: 'CLOSED',
      created: '2026-07-03T10:06:54.982779Z',
      updated: '2026-07-03T10:56:15.673941Z',
      powerImport: 12.5,
      maxPowerImport: 133.7,
      startEnergyImport: 1267.42,
      currentEnergyImport: 1330.26,
      lastEvEnergyPercent: 100,
      gradualWithdraw: true,
      rate: 0.65,
      rateId: 5,
      rateItemId: 103,
      enableRatePerTime: false,
      manualStop: false,
      paymentType: 'ACCOUNT',
      percLimit: 100,
      startEnergyPercent: 33,
      stationAddress: 'г. Минск, улица Натуралистов, 3',
      stopPurposeCode: 'CHARGING_COMPLETED_ACCORDING_TO_PRECHECK',
      rateType: 'COMMON',
      electricCurrent: 'DC',
      connectorMaxPower: 160,
      accountAfter: 9.15,
      createdByAdmin: false,
      connectorFullNumber: '#433-GB/T-1',
      paymentAmount: 40.85,
      electricVehicleId: 1001,
      electricVehicleName: 'Vehicle model',
      electricVehicleRegNumber: '',
      checkExist: true,
      changeCarAvailability: true,
      finalPayment: 40.85,
      barrierRaiseEnable: false,
      cameraParkingDiscountExists: false
    }], accountId)).toEqual([{
      hold: false,
      date: new Date('2026-07-03T10:53:12.977Z'),
      movements: [{ id: '910006', account: { id: accountId }, invoice: null, sum: -40.85, fee: 0 }],
      merchant: { title: 'BatteryFly', city: 'Минск', country: null, mcc: null, location: null },
      comment: `Зарядка · 62.84 кВт·ч по 0.65 BYN/кВт·ч · 45 мин · ${formatChargingPeriod(new Date('2026-07-03T10:06:00Z'), new Date('2026-07-03T10:53:00Z'))} · станция #433 · г. Минск, улица Натуралистов, 3 · GB/T`
    }])
  })
})
