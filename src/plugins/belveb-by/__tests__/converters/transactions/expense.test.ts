import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// operations-history records requested with the account IBAN, 2026-12-13, anonymized; see ../../fixtures/provenance.md.
describe('expense', () => {
  // fullName of the customer's profile, anonymized as in the records.
  const customerNames = ['ИВАНОВ ИВАН ИВАНОВИЧ']
  const byn: AccountOrCard = { id: 'BY22BELB3014100AB10010226000', type: AccountType.checking, title: 'Текущий счет BYN', instrument: 'BYN', syncIds: ['BY22BELB3014100AB10010226000'], balance: 0 }

  // Monthly fee of the service package, posted from the current account to a bank account.
  it('keeps the purpose of a fee posting between accounts', () => {
    const records = [{
      id: 6,
      transDate: '2026-02-16T22:36:19.000+03:00',
      transAmount: -2,
      transCurr: 'BYN',
      descriptionOperation: 'Списание средств',
      detailsOperation: 'СО СЧ. 100AB1-001 НА СЧ. 100AB1-320АБОНЕНТСКАЯ ПЛАТА ПУ "ВСЁ ПРОСТО" СОГЛ ТАР П.20^1.5.1',
      paymentInstrument: 'Текущий счет BYN',
      urlIcon: '/remote/operationsPicture/table3/27.svg',
      moneyBack: 0,
      serviceProvider: 'СО СЧ. 100AB1-001 НА СЧ. 100AB1-320АБОНЕНТСКАЯ ПЛАТА ПУ "ВСЁ ПРОСТО" СОГЛ ТАР П.20^1.5.1',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    expect(convertTransactions(records, byn, customerNames)).toEqual([{
      hold: false,
      date: new Date('2026-02-16T22:36:19.000+03:00'),
      movements: [{ id: null, account: { id: 'BY22BELB3014100AB10010226000' }, invoice: null, sum: -2, fee: 0 }],
      merchant: null,
      comment: 'АБОНЕНТСКАЯ ПЛАТА ПУ "ВСЁ ПРОСТО" СОГЛ ТАР П.20^1.5.1'
    }])
  })

  // ERIP payment (ibankGroupId 2300): provider brand, payment name (addInfo) without the ERIP personal account (a phone number), receipt id.
  it('converts an ERIP payment made in UP Online without the personal account', () => {
    const records = [{
      id: 1,
      transDate: '2026-12-03T09:04:08.868+03:00',
      transAmount: -250,
      transCurr: 'BYN',
      descriptionOperation: 'Пополнение карты',
      detailsOperation: '4468611',
      paymentInstrument: 'Текущий счет BYN',
      urlIcon: '/remote/operationsPicture/table1/default.svg',
      moneyBack: 0,
      serviceProvider: 'БНБ-Банк',
      serviceProviderFull: 'Открытое акционерное общество "Белорусский народный банк"',
      isReturn: false,
      fieldName1: 'Оплата услуги',
      detailsOperation1: 'Пополнение карты 375290000000',
      idCheck: 216386884,
      isRepeated: true,
      isOneClicked: true,
      serviceId: 4468611,
      paymentFor: '375290000000',
      operType: 'A',
      ibankGroupId: '2300',
      addInfo: 'Пополнение карты',
      state: 'A',
      sdboChannel: '1',
      personalAccount: '375290000000'
    }]

    expect(convertTransactions(records, byn, customerNames)).toEqual([{
      hold: null,
      date: new Date('2026-12-03T09:04:08.868+03:00'),
      movements: [{ id: '216386884', account: { id: 'BY22BELB3014100AB10010226000' }, invoice: null, sum: -250, fee: 0 }],
      merchant: { title: 'БНБ-Банк', city: null, country: null, mcc: null, location: null },
      comment: 'Пополнение карты'
    }])
  })
})
