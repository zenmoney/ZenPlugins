import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

// Complete statement operations, anonymized; see fixtures/provenance.md.
describe('income', () => {
  const current: AccountOrCard = { id: '200033333333', type: AccountType.checking, title: 'BYN Текущий счет', instrument: 'BYN', syncIds: ['BY30AEBK3014R030033333333333'], balance: 0 }
  const usdCard: AccountOrCard = { id: '3021111111111', type: AccountType.ccard, title: 'Дебетовые БПК, USD SV', instrument: 'USD', syncIds: ['BY66AEBK3014R030011111111111'], balance: 0 }

  // An incoming USD payment credited to the BYN current account after conversion; the bank fee follows as its own
  // operation (see expense.test.ts) and is not attached here.
  it('converts an incoming payment in another currency with its original amount', () => {
    const operations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'Дополнительный взнос',
      transactionDate: 1795162420000,
      operationDate: 1795162420000,
      transactionAmount: 1939.02,
      transactionCurrency: '840',
      operationAmount: 5759.86,
      operationCurrency: '933',
      operationSign: '1',
      actionGroup: 2,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 9546.43,
      operationCode: 2
    }]

    expect(convertTransactions(operations, current)).toEqual([{
      hold: false,
      date: new Date('2026-11-20T08:13:40.000Z'),
      movements: [{ id: null, account: { id: '200033333333' }, invoice: { sum: 1939.02, instrument: 'USD' }, sum: 5759.86, fee: 0 }],
      merchant: null,
      comment: 'Дополнительный взнос'
    }])
  })

  it('converts account credits with their operation names', () => {
    const operations = [
      {
        operationName: 'Зачисление по международному переводу',
        transactionDate: 1737551064000,
        operationDate: 1737551064000,
        transactionAmount: 297.14,
        transactionCurrency: '840',
        operationAmount: 297.14,
        operationCurrency: '840',
        operationSign: '1',
        actionGroup: 2,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 9068.48,
        operationCode: 2
      },
      {
        operationName: 'Капитализация (%% тек.периода ко вкладу)',
        transactionDate: 1738334558000,
        operationDate: 1738334558000,
        transactionAmount: 0.07,
        transactionCurrency: '840',
        operationAmount: 0.07,
        operationCurrency: '840',
        operationSign: '1',
        actionGroup: 19,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 9063.61,
        operationCode: 999
      },
      {
        operationName: 'Пополнение счета в кассе',
        transactionDate: 1698838116000,
        operationDate: 1698838116000,
        transactionAmount: 15,
        transactionCurrency: '840',
        operationAmount: 15,
        operationCurrency: '840',
        operationSign: '1',
        actionGroup: 2,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 3,
        operationCode: 2
      },
      {
        operationName: 'Зачисление доп. взноса с транзитного счета',
        transactionDate: 1706016575000,
        operationDate: 1706016575000,
        transactionAmount: 8990.06,
        transactionCurrency: '840',
        operationAmount: 8990.06,
        operationCurrency: '840',
        operationSign: '1',
        actionGroup: 2,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 9390.73,
        operationCode: 2
      }
    ]

    expect(convertTransactions(operations, usdCard)).toEqual([
      {
        hold: false,
        date: new Date('2025-01-22T13:04:24.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: 297.14, fee: 0 }],
        merchant: null,
        comment: 'Зачисление по международному переводу'
      },
      {
        hold: false,
        date: new Date('2025-01-31T14:42:38.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: 0.07, fee: 0 }],
        merchant: null,
        comment: 'Капитализация (%% тек.периода ко вкладу)'
      },
      {
        hold: false,
        date: new Date('2023-11-01T11:28:36.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: 15, fee: 0 }],
        merchant: null,
        comment: 'Пополнение счета в кассе'
      },
      {
        hold: false,
        date: new Date('2024-01-23T13:29:35.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: 8990.06, fee: 0 }],
        merchant: null,
        comment: 'Зачисление доп. взноса с транзитного счета'
      }
    ])
  })

  // `ON-LINE POPOLNENIE ERIP NEO` is the bank's ERIP terminal, not the sender. The card operation carries only the day.
  it('converts an ERIP top-up of the USD card paid in BYN', () => {
    const operations = [{
      operationName: 'Пополнение в ЕРИП карты on-line (физ. лица)',
      operationPlace: 'ON-LINE POPOLNENIE ERIP NEO',
      merchantId: '2600041',
      transactionAuthCode: '686718',
      transactionDate: 1738571268000,
      operationDate: 1738270800000,
      rrn: '0000103',
      mcc: '6012',
      transactionAmount: 50,
      transactionCurrency: '933',
      operationAmount: 14.37,
      operationCurrency: '840',
      operationSign: '1',
      actionGroup: 1802,
      operationClosingBalance: 9077.98,
      cardPAN: '4374890000005678',
      operationCode: 2
    }]

    expect(convertTransactions(operations, usdCard)).toEqual([{
      hold: false,
      date: new Date('2025-01-31T00:00:00.000+03:00'),
      movements: [{ id: null, account: { id: '3021111111111' }, invoice: { sum: 50, instrument: 'BYN' }, sum: 14.37, fee: 0 }],
      merchant: null,
      comment: 'Пополнение в ЕРИП карты on-line (физ. лица)'
    }])
  })

  it('converts an ERIP top-up of the current account', () => {
    const operations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'On-line пополнение договора через ЕРИП',
      transactionDate: 1766920578000,
      operationDate: 1766920578000,
      transactionAmount: 3,
      transactionCurrency: '933',
      operationAmount: 3,
      operationCurrency: '933',
      operationSign: '1',
      actionGroup: 2,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 3,
      operationCode: 2
    }]

    expect(convertTransactions(operations, current)).toEqual([{
      hold: false,
      date: new Date('2025-12-28T11:16:18.000Z'),
      movements: [{ id: null, account: { id: '200033333333' }, invoice: null, sum: 3, fee: 0 }],
      merchant: null,
      comment: 'On-line пополнение договора через ЕРИП'
    }])
  })

  // Account opening and monthly interest accruals of zero move no money.
  it('omits operations with zero amounts', () => {
    const usdCardOperations = [
      {
        operationName: 'On-line открытие текущего с БПК',
        transactionDate: 1698396423000,
        operationDate: 1698396423000,
        transactionAmount: 0,
        transactionCurrency: '840',
        operationAmount: 0,
        operationCurrency: '840',
        operationSign: '1',
        actionGroup: 1,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 0,
        cardPAN: '4374890000005678',
        operationCode: 1
      },
      {
        operationName: 'Капитализация (%% тек.периода ко вкладу)',
        transactionDate: 1698762281000,
        operationDate: 1698762281000,
        transactionAmount: 0,
        transactionCurrency: '840',
        operationAmount: 0,
        operationCurrency: '840',
        operationSign: '1',
        actionGroup: 19,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: -12,
        operationCode: 999
      }
    ]
    const currentOperations = [
      {
        accountType: '5',
        concreteType: '5',
        accountNumber: '200033333333',
        operationName: 'Открытие текущего счета без первоначального взноса',
        transactionDate: 1755694886000,
        operationDate: 1755694886000,
        transactionAmount: 0,
        transactionCurrency: '933',
        operationAmount: 0,
        operationCurrency: '933',
        operationSign: '1',
        actionGroup: 1,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 0,
        operationCode: 1
      },
      {
        accountType: '5',
        concreteType: '5',
        accountNumber: '200033333333',
        operationName: 'Капитализация по До востребования',
        transactionDate: 1756480584000,
        operationDate: 1756480584000,
        transactionAmount: 0,
        transactionCurrency: '933',
        operationAmount: 0,
        operationCurrency: '933',
        operationSign: '1',
        actionGroup: 19,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 0,
        operationCode: 1001
      }
    ]

    expect([...convertTransactions(usdCardOperations, usdCard), ...convertTransactions(currentOperations, current)]).toEqual([])
  })
})
