import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
// PowerBank kilowatts stay out of the result until Zenmoney confirms a kWh instrument:
// an account in an unknown instrument fails the whole synchronization.
describe('PowerBank operation', () => {
  it('skips granted and expired kilowatts', () => {
    expect(convertTransactions([{
      id: 910007,
      type: 'KW_ACCOUNT_PAYMENT',
      subtype: 'BURN_WITHDRAWAL',
      amount: 50,
      balanceAmount: -50,
      accountBefore: 50,
      accountAfter: 0,
      created: '2026-10-31T22:55:06.735158Z',
      invoiceTopUpExists: false
    }, {
      id: 910002,
      type: 'KW_ACCOUNT_PAYMENT',
      subtype: 'KW_COUPON_TOPUP',
      amount: 50,
      balanceAmount: 50,
      accountBefore: 0,
      accountAfter: 50,
      created: '2026-04-25T21:00:01.564421Z',
      invoiceTopUpExists: false
    }], [], 'batteryfly-by:5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91')).toEqual([])
  })
})
