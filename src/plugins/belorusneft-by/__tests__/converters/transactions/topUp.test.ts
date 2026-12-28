import { AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('topUp', () => {
  const accountId = 'belorusneft-by:62b7c45f-265e-41ca-9b85-70dfd40e5a36'

  it('imports a top-up as a transfer from the bank card it was paid with', () => {
    expect(convertTransactions({
      orders: [{
        id: 'dd197c24-4a4c-42e3-88b5-d470d7365d99',
        code: 8000004,
        transactionCode: null,
        accountId: 'a9f34a1f-9025-4e66-92d8-a93e3de18d67',
        accountFirstName: 'Ivan',
        accountLastName: 'Ivanov',
        status: 'Completed',
        dateTime: '2026-11-13T13:53:28.2343203+00:00',
        dateTimeLocal: '2026-11-13T16:53:28.23433',
        processType: 'TopUp',
        azsCode: '',
        azsCodeNormalized: '',
        azsDescription: '',
        azsAddress: 'Unknown azs',
        memberCode: 0,
        memberCodeNormalized: '',
        memberDescription: 'Unknown member',
        memberUnp: 0,
        checkNumber: null,
        checkDateTime: null,
        loyaltyCardCode: null,
        paymentCardId: 'e175df45-1fbe-4b68-9366-53a0545e61e3',
        paymentCardType: 'BankBePaid',
        paymentCardIssuerCode: 312,
        paymentCardIssuerCodeNormalized: '312',
        paymentCardCode: '4000000001',
        paymentCardCodeMasked: '400000****0001',
        paymentCardTokenId: '3fdce6a0-233e-486d-a865-dfc7b8680f95',
        carId: null,
        car: null,
        paymentTypeId: 'a9f0c822-1937-464e-8314-a571bc01fc89',
        paymentTypeCode: 76,
        priceCategoryCode: 0,
        products: [],
        productsRequired: [],
        sum: 4.15,
        sumRequired: 4.15,
        currencyCode: 933,
        currencyId: '1fde423e-f36b-1410-8a84-005c50242990',
        currency: {
          id: '1fde423e-f36b-1410-8a84-005c50242990',
          code: 933,
          codeSymbolic: 'BYN',
          description: 'Belarusian ruble'
        },
        shiftNumber: 0,
        shiftDate: '0001-01-01T00:00:00',
        posNumber: 0,
        parameters: [{ key: 'BankOrderCode', value: 'b73ac0c3-0715-42cf-885c-907f207695ac' }],
        bonusRequired: null,
        saleType: null,
        isPinRequired: false
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-11-13T13:53:28.234Z'),
      movements: [{ id: 'dd197c24-4a4c-42e3-88b5-d470d7365d99', account: { id: accountId }, invoice: null, sum: 4.15, fee: 0 }, { id: null, account: { type: AccountType.ccard, instrument: 'BYN', company: null, syncIds: ['400000****0001'] }, invoice: null, sum: -4.15, fee: 0 }],
      merchant: null,
      comment: null
    }])
  })
})
