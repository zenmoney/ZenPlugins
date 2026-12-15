import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// operations-history records requested with the account IBAN, 2026-12-13, anonymized; see ../../fixtures/provenance.md.
describe('income', () => {
  // fullName of the customer's profile, anonymized as in the records.
  const customerNames = ['ИВАНОВ ИВАН ИВАНОВИЧ']
  const byn: AccountOrCard = { id: 'BY22BELB3014100AB10010226000', type: AccountType.checking, title: 'Текущий счет BYN', instrument: 'BYN', syncIds: ['BY22BELB3014100AB10010226000'], balance: 0 }
  const usd: AccountOrCard = { id: 'BY89BELB3014100AB10030226000', type: AccountType.ccard, title: 'Текущий счет USD', instrument: 'USD', syncIds: ['BY89BELB3014100AB10030226000', '**** 1111', '**** 3333'], balance: 24986.79 }

  // Account posting: the sender is not named, the text identifies the payment order.
  it('keeps the payment order reference of an incoming transfer', () => {
    const records = [{
      id: 2,
      transDate: '2026-12-02T14:49:59.000+03:00',
      transAmount: 7616.03,
      transCurr: 'USD',
      descriptionOperation: 'Зачисление средств',
      detailsOperation: 'Перечисление по платежному поручению от 02.12.2026 №1146544',
      paymentInstrument: 'Текущий счет USD',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: 'Перечисление по платежному поручению от 02.12.2026 №1146544',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    expect(convertTransactions(records, usd, customerNames)).toEqual([{
      hold: false,
      date: new Date('2026-12-02T14:49:59.000+03:00'),
      movements: [{ id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: null, sum: 7616.03, fee: 0 }],
      merchant: null,
      comment: 'Перечисление по платежному поручению от 02.12.2026 №1146544'
    }])
  })

  // Monthly posting at the end of a month with an empty description (account interest).
  it('converts a posting without a description', () => {
    const records = [{
      id: 3,
      transDate: '2026-12-01T00:41:02.000+03:00',
      transAmount: 0.01,
      transCurr: 'USD',
      descriptionOperation: 'Зачисление средств',
      detailsOperation: '',
      paymentInstrument: 'Текущий счет USD',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: '',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    expect(convertTransactions(records, usd, customerNames)).toEqual([{
      hold: false,
      date: new Date('2026-12-01T00:41:02.000+03:00'),
      movements: [{ id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: null, sum: 0.01, fee: 0 }],
      merchant: null,
      comment: null
    }])
  })

  // Top-up of the account through ERIP from another bank: `СО СЧ. <debit> НА СЧ. <credit><purpose>`; the payer is the customer.
  it('removes the account numbers and the customer name from the purpose of a posting between accounts', () => {
    const records = [{
      id: 7,
      transDate: '2026-02-16T18:36:29.000+03:00',
      transAmount: 1000,
      transCurr: 'BYN',
      descriptionOperation: 'Зачисление средств',
      detailsOperation: 'СО СЧ. 792078-020 НА СЧ. 100AB1-001ПЛ.ЕРИП ОТ 16.02.2026 6422480319 ПОПОЛН.ТЕК.(РАСЧ.) БАНК.СЧ. БЕЗ НДС ИВАНОВ ИВАН ИВАНОВИЧ',
      paymentInstrument: 'Текущий счет BYN',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: 'СО СЧ. 792078-020 НА СЧ. 100AB1-001ПЛ.ЕРИП ОТ 16.02.2026 6422480319 ПОПОЛН.ТЕК.(РАСЧ.) БАНК.СЧ. БЕЗ НДС ИВАНОВ ИВАН ИВАНОВИЧ',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    expect(convertTransactions(records, byn, customerNames)).toEqual([{
      hold: false,
      date: new Date('2026-02-16T18:36:29.000+03:00'),
      movements: [{ id: null, account: { id: 'BY22BELB3014100AB10010226000' }, invoice: null, sum: 1000, fee: 0 }],
      merchant: null,
      comment: 'ПЛ.ЕРИП ОТ 16.02.2026 6422480319 ПОПОЛН.ТЕК.(РАСЧ.) БАНК.СЧ. БЕЗ НДС'
    }])
  })
})
