import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// operations-history records requested with the account IBAN, 2026-12-13, anonymized; see ../../fixtures/provenance.md.
describe('purchase', () => {
  // fullName of the customer's profile, anonymized as in the records.
  const customerNames = ['ИВАНОВ ИВАН ИВАНОВИЧ']
  const byn: AccountOrCard = { id: 'BY22BELB3014100AB10010226000', type: AccountType.checking, title: 'Текущий счет BYN', instrument: 'BYN', syncIds: ['BY22BELB3014100AB10010226000'], balance: 0 }

  // Card purchase listed as an account posting at 23:59:59 of the posting day; the text has the operation day.
  // Card processing prints BYN as BYB: the 50.00 BYB operation debits 50 BYN.
  it('takes the operation day, merchant and amount of a card purchase from its account posting', () => {
    const records = [{
      id: 2,
      transDate: '2026-06-13T23:59:59.000+03:00',
      transAmount: -50,
      transCurr: 'BYN',
      descriptionOperation: 'Списание средств',
      detailsOperation: 'Покупка товара / получение услуг IB SBS ERIP FIN SERVICES I-B ОПР N6732216740 50.00 BYB дата опер.13\\06\\2026, карта 9..4444',
      paymentInstrument: 'Текущий счет BYN',
      urlIcon: '/remote/operationsPicture/table3/27.svg',
      moneyBack: 0,
      serviceProvider: 'Покупка товара / получение услуг IB SBS ERIP FIN SERVICES I-B ОПР N6732216740 50.00 BYB дата опер.13\\06\\2026, карта 9..4444',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    expect(convertTransactions(records, byn, customerNames)).toEqual([{
      hold: false,
      date: new Date(2026, 5, 13),
      movements: [{ id: null, account: { id: 'BY22BELB3014100AB10010226000' }, invoice: null, sum: -50, fee: 0 }],
      merchant: { title: 'ERIP FIN SERVICES I-B', city: 'IB SBS', country: null, mcc: null, location: null },
      comment: null
    }])
  })
})
