import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { adjustTransactions } from '../../../../../common/transactionGroupHandler'

// Both sides of transfers between the customer's own accounts, from operations-history requested with each account IBAN,
// 2026-12-13, anonymized; see ../../fixtures/provenance.md. The sum of all records of each account equals its balance.
describe('transfer between own accounts', () => {
  // fullName of the customer's profile, anonymized as in the records.
  const customerNames = ['ИВАНОВ ИВАН ИВАНОВИЧ']
  const usd: AccountOrCard = { id: 'BY89BELB3014100AB10030226000', type: AccountType.ccard, title: 'Текущий счет USD', instrument: 'USD', syncIds: ['BY89BELB3014100AB10030226000', '**** 1111', '**** 3333'], balance: 24986.79 }
  const eur: AccountOrCard = { id: 'BY74BELB3014100AB10040226000', type: AccountType.ccard, title: 'Текущий счет EUR', instrument: 'EUR', syncIds: ['BY74BELB3014100AB10040226000', '**** 2222'], balance: 5091.35 }
  const deposit: AccountOrCard = { id: 'BY51BELB3404100AB10020226000', type: AccountType.checking, title: 'Зручны анл@йн', instrument: 'USD', syncIds: ['BY51BELB3404100AB10020226000'], savings: true, balance: 200 }

  // Card records (operType C) of a transfer from card **** 2222 (EUR) to card **** 1111 (USD account).
  it('groups the card records of a transfer between own cards', () => {
    const eurRecords = [{
      id: 3,
      transDate: '2026-10-19T18:40:05.000+03:00',
      transAmount: -33.97,
      transCurr: 'EUR',
      descriptionOperation: 'Перевод (списание)',
      detailsOperation: 'BVB PEREVOD SAME CARD',
      accountDate: '2026-10-20',
      paymentInstrument: '**** 2222',
      urlIcon: '/remote/operationsPicture/table3/27.svg',
      moneyBack: 0,
      serviceProvider: 'BVB PEREVOD SAME CARD',
      isReturn: false,
      sicCode: '6028',
      transCountry: 'Belarus',
      transCity: 'IB SBS',
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'C',
      cardId: '100000021'
    }]
    const usdRecords = [{
      id: 6,
      transDate: '2026-10-19T18:40:05.000+03:00',
      transAmount: 33.97,
      transCurr: 'EUR',
      descriptionOperation: 'Перевод (зачисление)',
      detailsOperation: 'BVB PEREVOD SAME CARD',
      accAmount: 37.71,
      accCurr: 'USD',
      accountDate: '2026-10-20',
      paymentInstrument: '**** 1111',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: 'BVB PEREVOD SAME CARD',
      isReturn: false,
      sicCode: '6028',
      transCountry: 'Belarus',
      transCity: 'IB SBS',
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'C',
      cardId: '100000011'
    }]

    const eurRecordsSide = convertTransactions(eurRecords, eur, customerNames)
    expect(eurRecordsSide).toEqual([{
      hold: false,
      date: new Date('2026-10-19T18:40:05.000+03:00'),
      movements: [{ id: null, account: { id: 'BY74BELB3014100AB10040226000' }, invoice: null, sum: -33.97, fee: 0 }],
      merchant: { title: 'BVB PEREVOD SAME CARD', city: 'IB SBS', country: 'Belarus', mcc: 6028, location: null },
      comment: null,
      groupKeys: ['card-transfer|2026-10-19|BVB PEREVOD SAME CARD|33.97|EUR']
    }])
    const usdRecordsSide = convertTransactions(usdRecords, usd, customerNames)
    expect(usdRecordsSide).toEqual([{
      hold: false,
      date: new Date('2026-10-19T18:40:05.000+03:00'),
      movements: [{ id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: { sum: 33.97, instrument: 'EUR' }, sum: 37.71, fee: 0 }],
      merchant: { title: 'BVB PEREVOD SAME CARD', city: 'IB SBS', country: 'Belarus', mcc: 6028, location: null },
      comment: null,
      groupKeys: ['card-transfer|2026-10-19|BVB PEREVOD SAME CARD|33.97|EUR']
    }])

    expect(adjustTransactions({ transactions: [...eurRecordsSide, ...usdRecordsSide] })).toEqual([{
      hold: false,
      date: new Date('2026-10-19T18:40:05.000+03:00'),
      movements: [
        { id: null, account: { id: 'BY74BELB3014100AB10040226000' }, invoice: null, sum: -33.97, fee: 0 },
        { id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: { sum: 33.97, instrument: 'EUR' }, sum: 37.71, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })

  // The same kind of transfer once its card records are no longer returned: account postings at 23:59:59 with the operation
  // day and the operation amount in the text. The two postings have different operation numbers.
  it('groups the account postings of a transfer between own cards', () => {
    const eurRecords = [{
      id: 7,
      transDate: '2026-07-20T23:59:59.000+03:00',
      transAmount: -32.88,
      transCurr: 'EUR',
      descriptionOperation: 'Списание средств',
      detailsOperation: 'Перевод/зачисление средств IB SBS BVB PEREVOD SAME CARD ОПР N7211802650 32.88 EUR дата опер.20\\07\\2026, карта 9..2222',
      paymentInstrument: 'Текущий счет EUR',
      urlIcon: '/remote/operationsPicture/table3/27.svg',
      moneyBack: 0,
      serviceProvider: 'Перевод/зачисление средств IB SBS BVB PEREVOD SAME CARD ОПР N7211802650 32.88 EUR дата опер.20\\07\\2026, карта 9..2222',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]
    const usdRecords = [{
      id: 14,
      transDate: '2026-07-20T23:59:59.000+03:00',
      transAmount: 37.15,
      transCurr: 'USD',
      descriptionOperation: 'Зачисление средств',
      detailsOperation: 'Перевод/зачисление средств IB SBS BVB PEREVOD SAME CARD ОПР N7211802660 32.88 EUR дата опер.20\\07\\2026, карта 9..1111',
      paymentInstrument: 'Текущий счет USD',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: 'Перевод/зачисление средств IB SBS BVB PEREVOD SAME CARD ОПР N7211802660 32.88 EUR дата опер.20\\07\\2026, карта 9..1111',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    const eurRecordsSide = convertTransactions(eurRecords, eur, customerNames)
    expect(eurRecordsSide).toEqual([{
      hold: false,
      date: new Date(2026, 6, 20),
      movements: [{ id: null, account: { id: 'BY74BELB3014100AB10040226000' }, invoice: null, sum: -32.88, fee: 0 }],
      merchant: { title: 'BVB PEREVOD SAME CARD', city: 'IB SBS', country: null, mcc: null, location: null },
      comment: null,
      groupKeys: ['card-transfer|2026-07-20|BVB PEREVOD SAME CARD|32.88|EUR']
    }])
    const usdRecordsSide = convertTransactions(usdRecords, usd, customerNames)
    expect(usdRecordsSide).toEqual([{
      hold: false,
      date: new Date(2026, 6, 20),
      movements: [{ id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: { sum: 32.88, instrument: 'EUR' }, sum: 37.15, fee: 0 }],
      merchant: { title: 'BVB PEREVOD SAME CARD', city: 'IB SBS', country: null, mcc: null, location: null },
      comment: null,
      groupKeys: ['card-transfer|2026-07-20|BVB PEREVOD SAME CARD|32.88|EUR']
    }])

    expect(adjustTransactions({ transactions: [...eurRecordsSide, ...usdRecordsSide] })).toEqual([{
      hold: false,
      date: new Date(2026, 6, 20),
      movements: [
        { id: null, account: { id: 'BY74BELB3014100AB10040226000' }, invoice: null, sum: -32.88, fee: 0 },
        { id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: { sum: 32.88, instrument: 'EUR' }, sum: 37.15, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })

  // Both postings have the same moment and text; the amounts are in the currencies of the accounts.
  it('groups the postings of a currency exchange between own accounts', () => {
    const eurRecords = [{
      id: 9,
      transDate: '2026-06-22T11:20:30.000+03:00',
      transAmount: -33.97,
      transCurr: 'EUR',
      descriptionOperation: 'Списание средств',
      detailsOperation: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты',
      paymentInstrument: 'Текущий счет EUR',
      urlIcon: '/remote/operationsPicture/table3/27.svg',
      moneyBack: 0,
      serviceProvider: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]
    const usdRecords = [{
      id: 17,
      transDate: '2026-06-22T11:20:30.000+03:00',
      transAmount: 38.73,
      transCurr: 'USD',
      descriptionOperation: 'Зачисление средств',
      detailsOperation: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты',
      paymentInstrument: 'Текущий счет USD',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    const eurRecordsSide = convertTransactions(eurRecords, eur, customerNames)
    expect(eurRecordsSide).toEqual([{
      hold: false,
      date: new Date('2026-06-22T11:20:30.000+03:00'),
      movements: [{ id: null, account: { id: 'BY74BELB3014100AB10040226000' }, invoice: null, sum: -33.97, fee: 0 }],
      merchant: null,
      comment: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты',
      groupKeys: ['conversion|2026-06-22T11:20:30.000+03:00']
    }])
    const usdRecordsSide = convertTransactions(usdRecords, usd, customerNames)
    expect(usdRecordsSide).toEqual([{
      hold: false,
      date: new Date('2026-06-22T11:20:30.000+03:00'),
      movements: [{ id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: null, sum: 38.73, fee: 0 }],
      merchant: null,
      comment: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты',
      groupKeys: ['conversion|2026-06-22T11:20:30.000+03:00']
    }])

    expect(adjustTransactions({ transactions: [...eurRecordsSide, ...usdRecordsSide] })).toEqual([{
      hold: false,
      date: new Date('2026-06-22T11:20:30.000+03:00'),
      movements: [
        { id: null, account: { id: 'BY74BELB3014100AB10040226000' }, invoice: null, sum: -33.97, fee: 0 },
        { id: null, account: { id: 'BY89BELB3014100AB10030226000' }, invoice: null, sum: 38.73, fee: 0 }
      ],
      merchant: null,
      comment: 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты'
    }])
  })

  // Deposit opening made in UP Online (ibankGroupId 2410) and the posting on the new deposit at the same second.
  // The deposit posting text is technical: deposit account, contract date, deposit name and holder name.
  it('groups a deposit opening with the credit to the deposit', () => {
    const usdRecords = [{
      id: 1,
      transDate: '2026-12-02T15:14:30.742+03:00',
      transAmount: -200,
      transCurr: 'USD',
      descriptionOperation: 'Открытие депозита',
      paymentInstrument: 'Текущий счет USD',
      urlIcon: '/remote/operationsPicture/table3/12.svg',
      moneyBack: 0,
      serviceProvider: 'Открытие депозита',
      isReturn: false,
      detailsOperation1: 'VF021226-0001',
      idCheck: 216367805,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      paymentFor: 'VF021226-0001',
      operType: 'A',
      ibankGroupId: '2410',
      state: 'A',
      sdboChannel: '1'
    }]
    const depositRecords = [{
      id: 1,
      transDate: '2026-12-02T15:14:30.000+03:00',
      transAmount: 200,
      transCurr: 'USD',
      descriptionOperation: 'Зачисление средств',
      detailsOperation: 'зачис.в деп.100AB1002 сог.дог от 02.12.26 Зручны анл@йн ИВАНОВ ИВАН ИВАНОВИЧ',
      paymentInstrument: 'BY51BELB3404100AB10020226000',
      urlIcon: '/remote/operationsPicture/table3/28.svg',
      moneyBack: 0,
      serviceProvider: 'зачис.в деп.100AB1002 сог.дог от 02.12.26 Зручны анл@йн ИВАНОВ ИВАН ИВАНОВИЧ',
      isReturn: false,
      isRepeated: false,
      isOneClicked: false,
      isAddToFavorites: false,
      operType: 'A'
    }]

    const usdRecordsSide = convertTransactions(usdRecords, usd, customerNames)
    expect(usdRecordsSide).toEqual([{
      hold: null,
      date: new Date('2026-12-02T15:14:30.742+03:00'),
      movements: [{ id: '216367805', account: { id: 'BY89BELB3014100AB10030226000' }, invoice: null, sum: -200, fee: 0 }],
      merchant: null,
      comment: 'Открытие депозита',
      groupKeys: ['deposit|2026-12-02T15:14:30|200.00|USD']
    }])
    const depositRecordsSide = convertTransactions(depositRecords, deposit, customerNames)
    expect(depositRecordsSide).toEqual([{
      hold: false,
      date: new Date('2026-12-02T15:14:30.000+03:00'),
      movements: [{ id: null, account: { id: 'BY51BELB3404100AB10020226000' }, invoice: null, sum: 200, fee: 0 }],
      merchant: null,
      comment: null,
      groupKeys: ['deposit|2026-12-02T15:14:30|200.00|USD']
    }])

    expect(adjustTransactions({ transactions: [...usdRecordsSide, ...depositRecordsSide] })).toEqual([{
      hold: null,
      date: new Date('2026-12-02T15:14:30.000+03:00'),
      movements: [
        { id: '216367805', account: { id: 'BY89BELB3014100AB10030226000' }, invoice: null, sum: -200, fee: 0 },
        { id: null, account: { id: 'BY51BELB3404100AB10020226000' }, invoice: null, sum: 200, fee: 0 }
      ],
      merchant: null,
      comment: 'Открытие депозита'
    }])
  })
})
