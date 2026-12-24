import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('balanceTransfer', () => {
  const accountId = 'belorusneft-by:62b7c45f-265e-41ca-9b85-70dfd40e5a36'

  // The wallet of the old Malanka application moved here; `sum` is zero, the amount is in `sumRequired`.
  it('imports the balance moved from the old wallet as an income', () => {
    expect(convertTransactions({
      orders: [{
        id: '670ac821-aec8-4026-90ea-126ce8cdee8d',
        code: 8000005,
        transactionCode: null,
        accountId: 'a9f34a1f-9025-4e66-92d8-a93e3de18d67',
        accountFirstName: 'Ivan',
        accountLastName: 'Ivanov',
        status: 'Completed',
        dateTime: '2026-11-13T08:43:44.6221046+00:00',
        dateTimeLocal: '2026-11-13T11:43:44.6221114',
        processType: 'Correction',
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
        paymentCardId: '62b7c45f-265e-41ca-9b85-70dfd40e5a36',
        paymentCardType: 'Balance',
        paymentCardIssuerCode: 0,
        paymentCardIssuerCodeNormalized: '',
        paymentCardCode: '',
        paymentCardCodeMasked: '',
        paymentCardTokenId: '',
        carId: null,
        car: null,
        paymentTypeId: '34b792f7-804a-4175-b69a-80e422f8b5e9',
        paymentTypeCode: 74,
        priceCategoryCode: 0,
        products: [],
        productsRequired: [],
        sum: 0,
        sumRequired: 154.85,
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
        parameters: [{ key: 'PayForce', value: true }, { key: 'OrderIdExternal', value: '4fc25647-a250-4215-aaf8-56a7b199cab8' }, { key: 'IsLegacyBalanceTransfer', value: true }, { key: 'CorrectionType', value: 'Credit' }],
        bonusRequired: null,
        saleType: null,
        isPinRequired: false
      }],
      chargingSessions: []
    }, accountId)).toEqual([{
      hold: false,
      date: new Date('2026-11-13T08:43:44.622Z'),
      movements: [{ id: '670ac821-aec8-4026-90ea-126ce8cdee8d', account: { id: accountId }, invoice: null, sum: 154.85, fee: 0 }],
      merchant: null,
      comment: 'Перенос баланса из приложения Malanka'
    }])
  })
})
