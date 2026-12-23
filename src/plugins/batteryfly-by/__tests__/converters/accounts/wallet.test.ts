import { AccountType } from '../../../../../types/zenmoney'
import { convertAccount } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('wallet account', () => {
  // The PowerBank kWh balance (`kwAmount`) is not imported until Zenmoney confirms a kWh instrument.
  it('converts the personal BYN wallet', () => {
    expect(convertAccount({
      paymentCard: { id: 50001, brand: 'master', last4: '0001' },
      accountList: [{ id: '5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91', amount: 9.15, type: 'personal', kwAmount: 0, kwAmountExpiry: 0 }],
      oplati: true,
      promisedAvailable: false,
      availablePaymentMethods: ['ACCOUNT', 'CARD', 'BUSINESS_ACCOUNT', 'OPLATI', 'KWACCOUNT'],
      powerbankPointsExpiryPeriod: 180,
      bonusPaymentMode: 'MIXED',
      allPaymentCards: [{ id: 50001, brand: 'master', last4: '0001' }],
      multiplePaymentCardsEnabled: true,
      epos: true,
      couponBalances: [],
      accountCouponAmount: 0
    })).toEqual({
      id: 'batteryfly-by:5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91',
      type: AccountType.checking,
      title: 'BatteryFly Кошелёк',
      instrument: 'BYN',
      balance: 9.15,
      syncIds: ['5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91']
    })
  })
})
