import { adjustTransactions } from '../../../../../common/transactionGroupHandler'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions, mergeOwnTransfers } from '../../../converters'

// Complete statement operations (products/getCurrentAccountStatement and products/getCardAccountStatement), anonymized;
// see fixtures/provenance.md. The customer confirmed that these debits of the current account were transfers to their cards.
describe('transfers between the customer\'s accounts', () => {
  const current: AccountOrCard = { id: '200033333333', type: AccountType.checking, title: 'BYN Текущий счет', instrument: 'BYN', syncIds: ['BY30AEBK3014R030033333333333'], balance: 0 }
  const bynCard: AccountOrCard = { id: '4002222222222', type: AccountType.ccard, title: 'Visa Virtuon, BYN SV', instrument: 'BYN', syncIds: ['BY50AEBK3014R030022222222222', '4***********1234'], balance: 0 }
  const usdCard: AccountOrCard = { id: '3021111111111', type: AccountType.ccard, title: 'Дебетовые БПК, USD SV', instrument: 'USD', syncIds: ['BY66AEBK3014R030011111111111'], balance: 0 }

  // The card is credited in the same second as the current account is debited, and the card then pays out the same
  // amount on the same day. The payment has no transfer key, so it does not prevent the transfer from being matched.
  it('merges a current account debit with the card top-up and keeps the following card payment', () => {
    const currentOperations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'Выдача части на другой счет',
      transactionDate: 1782462013000,
      operationDate: 1782462013000,
      transactionAmount: 563.18,
      transactionCurrency: '933',
      operationAmount: 563.18,
      operationCurrency: '933',
      operationSign: '-1',
      actionGroup: 3,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 0,
      operationCode: 3
    }]
    const cardOperations = [
      {
        operationName: 'Пополнение наличными в ПВН',
        operationPlace: 'OPLATA USLUG - NEO',
        merchantId: '2600001',
        transactionAuthCode: '189720',
        transactionDate: 1782713840000,
        operationDate: 1782462013000,
        mcc: '4900',
        transactionAmount: 563.18,
        transactionCurrency: '933',
        operationAmount: 563.18,
        operationCurrency: '933',
        operationSign: '1',
        actionGroup: 1802,
        operationClosingBalance: 563.18,
        cardPAN: '4374880000001234',
        operationCode: 2
      },
      {
        operationName: 'Оплата услуг Нео Банк Азия (физ. лица)',
        operationPlace: 'OPLATA USLUG - NEO',
        merchantId: '2600001',
        transactionAuthCode: '739270',
        transactionDate: 1782713840000,
        operationDate: 1782462135000,
        mcc: '4900',
        transactionAmount: 563.18,
        transactionCurrency: '933',
        operationAmount: 563.18,
        operationCurrency: '933',
        operationSign: '-1',
        actionGroup: 1802,
        operationClosingBalance: 0,
        cardPAN: '4374880000001234',
        operationCode: 3
      }
    ]

    const currentSide = convertTransactions(currentOperations, current)
    const cardSides = convertTransactions(cardOperations, bynCard)
    expect([...currentSide, ...cardSides]).toEqual([
      {
        hold: false,
        date: new Date('2026-06-26T08:20:13.000Z'),
        movements: [{ id: null, account: { id: '200033333333' }, invoice: null, sum: -563.18, fee: 0 }],
        merchant: null,
        comment: 'Выдача части на другой счет',
        groupKeys: ['2026-06-26|563.18|BYN']
      },
      {
        hold: false,
        date: new Date('2026-06-26T08:20:13.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: null, sum: 563.18, fee: 0 }],
        merchant: null,
        comment: 'Пополнение наличными в ПВН',
        groupKeys: ['2026-06-26|563.18|BYN']
      },
      {
        hold: false,
        date: new Date('2026-06-26T08:22:15.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: null, sum: -563.18, fee: 0 }],
        merchant: null,
        comment: 'Оплата услуг Нео Банк Азия (физ. лица)'
      }
    ])
    expect(adjustTransactions({ transactions: [...currentSide, ...cardSides], groupHandlers: [mergeOwnTransfers] })).toEqual([
      {
        hold: false,
        date: new Date('2026-06-26T08:20:13.000Z'),
        movements: [
          { id: null, account: { id: '200033333333' }, invoice: null, sum: -563.18, fee: 0 },
          { id: null, account: { id: '4002222222222' }, invoice: null, sum: 563.18, fee: 0 }
        ],
        merchant: null,
        comment: null
      },
      {
        hold: false,
        date: new Date('2026-06-26T08:22:15.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: null, sum: -563.18, fee: 0 }],
        merchant: null,
        comment: 'Оплата услуг Нео Банк Азия (физ. лица)'
      }
    ])
  })

  // The top-up of the card was dated one second after the debit; the transfer keys are bucketed by Belarus day.
  it('merges sides dated one second apart late in the evening', () => {
    const currentOperations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'Выдача части на другой счет',
      transactionDate: 1755808698000,
      operationDate: 1755808698000,
      transactionAmount: 1,
      transactionCurrency: '933',
      operationAmount: 1,
      operationCurrency: '933',
      operationSign: '-1',
      actionGroup: 3,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 0,
      operationCode: 3
    }]
    const cardOperations = [{
      operationName: 'Пополнение наличными в ПВН',
      operationPlace: 'OPLATA USLUG - NEO',
      merchantId: '2600001',
      transactionAuthCode: '736610',
      transactionDate: 1755859652000,
      operationDate: 1755808699000,
      mcc: '4900',
      transactionAmount: 1,
      transactionCurrency: '933',
      operationAmount: 1,
      operationCurrency: '933',
      operationSign: '1',
      actionGroup: 1802,
      operationClosingBalance: 1,
      cardPAN: '4374880000001234',
      operationCode: 2
    }]

    const sides = [...convertTransactions(currentOperations, current), ...convertTransactions(cardOperations, bynCard)]
    expect(sides).toEqual([
      {
        hold: false,
        date: new Date('2025-08-21T20:38:18.000Z'),
        movements: [{ id: null, account: { id: '200033333333' }, invoice: null, sum: -1, fee: 0 }],
        merchant: null,
        comment: 'Выдача части на другой счет',
        groupKeys: ['2025-08-21|1|BYN']
      },
      {
        hold: false,
        date: new Date('2025-08-21T20:38:19.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: null, sum: 1, fee: 0 }],
        merchant: null,
        comment: 'Пополнение наличными в ПВН',
        groupKeys: ['2025-08-21|1|BYN']
      }
    ])
    expect(adjustTransactions({ transactions: sides, groupHandlers: [mergeOwnTransfers] })).toEqual([{
      hold: false,
      date: new Date('2025-08-21T20:38:18.000Z'),
      movements: [
        { id: null, account: { id: '200033333333' }, invoice: null, sum: -1, fee: 0 },
        { id: null, account: { id: '4002222222222' }, invoice: null, sum: 1, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })

  it('merges an online top-up of the card from the current account', () => {
    const currentOperations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'Выдача части на другой счет',
      transactionDate: 1795169017000,
      operationDate: 1795169017000,
      transactionAmount: 9517.63,
      transactionCurrency: '933',
      operationAmount: 9517.63,
      operationCurrency: '933',
      operationSign: '-1',
      actionGroup: 3,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 0,
      operationCode: 3
    }]
    const cardOperations = [{
      operationName: 'On-line пополнение в устройствах Банка',
      operationPlace: 'OPLATA USLUG - NEO',
      merchantId: '2600001',
      transactionAuthCode: '530750',
      transactionDate: 1795414401000,
      operationDate: 1795169017000,
      mcc: '4900',
      transactionAmount: 9517.63,
      transactionCurrency: '933',
      operationAmount: 9517.63,
      operationCurrency: '933',
      operationSign: '1',
      actionGroup: 1802,
      operationClosingBalance: 9517.63,
      cardPAN: '4374880000001234',
      operationCode: 2
    }]

    const sides = [...convertTransactions(currentOperations, current), ...convertTransactions(cardOperations, bynCard)]
    expect(sides).toEqual([
      {
        hold: false,
        date: new Date('2026-11-20T10:03:37.000Z'),
        movements: [{ id: null, account: { id: '200033333333' }, invoice: null, sum: -9517.63, fee: 0 }],
        merchant: null,
        comment: 'Выдача части на другой счет',
        groupKeys: ['2026-11-20|9517.63|BYN']
      },
      {
        hold: false,
        date: new Date('2026-11-20T10:03:37.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: null, sum: 9517.63, fee: 0 }],
        merchant: null,
        comment: 'On-line пополнение в устройствах Банка',
        groupKeys: ['2026-11-20|9517.63|BYN']
      }
    ])
    expect(adjustTransactions({ transactions: sides, groupHandlers: [mergeOwnTransfers] })).toEqual([{
      hold: false,
      date: new Date('2026-11-20T10:03:37.000Z'),
      movements: [
        { id: null, account: { id: '200033333333' }, invoice: null, sum: -9517.63, fee: 0 },
        { id: null, account: { id: '4002222222222' }, invoice: null, sum: 9517.63, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })

  // The BYN current account bought 1 USD for the USD card account: the debit is in BYN with the USD amount as the
  // transaction amount, and the card was credited 20 seconds later. The key uses the transfer currency of both sides.
  it('merges a currency purchase from the current account to the USD card account', () => {
    const currentOperations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'Выдача части на другой счет',
      transactionDate: 1766920676000,
      operationDate: 1766920676000,
      transactionAmount: 1,
      transactionCurrency: '840',
      operationAmount: 2.92,
      operationCurrency: '933',
      operationSign: '-1',
      actionGroup: 3,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 0.08,
      operationCode: 3
    }]
    const cardOperations = [{
      operationName: 'Пополнение наличными в ПВН',
      operationPlace: 'OPLATA USLUG - NEO',
      merchantId: '2600001',
      transactionAuthCode: '517540',
      transactionDate: 1767004649000,
      operationDate: 1766920696000,
      mcc: '4900',
      transactionAmount: 1,
      transactionCurrency: '840',
      operationAmount: 1,
      operationCurrency: '840',
      operationSign: '1',
      actionGroup: 1802,
      operationClosingBalance: 1.01,
      cardPAN: '4374890000005678',
      operationCode: 2
    }]

    const sides = [...convertTransactions(currentOperations, current), ...convertTransactions(cardOperations, usdCard)]
    expect(sides).toEqual([
      {
        hold: false,
        date: new Date('2025-12-28T11:17:56.000Z'),
        movements: [{ id: null, account: { id: '200033333333' }, invoice: { sum: -1, instrument: 'USD' }, sum: -2.92, fee: 0 }],
        merchant: null,
        comment: 'Выдача части на другой счет',
        groupKeys: ['2025-12-28|1|USD']
      },
      {
        hold: false,
        date: new Date('2025-12-28T11:18:16.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: 1, fee: 0 }],
        merchant: null,
        comment: 'Пополнение наличными в ПВН',
        groupKeys: ['2025-12-28|1|USD']
      }
    ])
    expect(adjustTransactions({ transactions: sides, groupHandlers: [mergeOwnTransfers] })).toEqual([{
      hold: false,
      date: new Date('2025-12-28T11:17:56.000Z'),
      movements: [
        { id: null, account: { id: '200033333333' }, invoice: { sum: -1, instrument: 'USD' }, sum: -2.92, fee: 0 },
        { id: null, account: { id: '3021111111111' }, invoice: null, sum: 1, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })

  // The USD card paid out 1.01 USD as a bank service payment and the BYN card was credited 2.89 BYN for 1.01 USD
  // 22 minutes later. A service payment is not identified as a transfer to the customer's account, so both stay
  // as they are; the unmatched top-up keeps its operation name.
  it('keeps a card top-up without a matching debit as income', () => {
    const usdCardOperations = [{
      operationName: 'Оплата услуг Нео Банк Азия (физ. лица)',
      operationPlace: 'OPLATA USLUG - NEO',
      merchantId: '2600001',
      transactionAuthCode: '670530',
      transactionDate: 1767004649000,
      operationDate: 1766920737000,
      mcc: '4900',
      transactionAmount: 1.01,
      transactionCurrency: '840',
      operationAmount: 1.01,
      operationCurrency: '840',
      operationSign: '-1',
      actionGroup: 1802,
      operationClosingBalance: 0,
      cardPAN: '4374890000005678',
      operationCode: 3
    }]
    const bynCardOperations = [{
      operationName: 'Пополнение наличными в ПВН',
      operationPlace: 'OPLATA USLUG - NEO',
      merchantId: '2600001',
      transactionAuthCode: '555010',
      transactionDate: 1767004649000,
      operationDate: 1766922041000,
      mcc: '4900',
      transactionAmount: 1.01,
      transactionCurrency: '840',
      operationAmount: 2.89,
      operationCurrency: '933',
      operationSign: '1',
      actionGroup: 1802,
      operationClosingBalance: 2.89,
      cardPAN: '4374880000001234',
      operationCode: 2
    }]

    const sides = [...convertTransactions(usdCardOperations, usdCard), ...convertTransactions(bynCardOperations, bynCard)]
    expect(sides).toEqual([
      {
        hold: false,
        date: new Date('2025-12-28T11:18:57.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: -1.01, fee: 0 }],
        merchant: null,
        comment: 'Оплата услуг Нео Банк Азия (физ. лица)'
      },
      {
        hold: false,
        date: new Date('2025-12-28T11:40:41.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: { sum: 1.01, instrument: 'USD' }, sum: 2.89, fee: 0 }],
        merchant: null,
        comment: 'Пополнение наличными в ПВН',
        groupKeys: ['2025-12-28|1.01|USD']
      }
    ])
    expect(adjustTransactions({ transactions: sides, groupHandlers: [mergeOwnTransfers] })).toEqual([
      {
        hold: false,
        date: new Date('2025-12-28T11:18:57.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: -1.01, fee: 0 }],
        merchant: null,
        comment: 'Оплата услуг Нео Банк Азия (физ. лица)'
      },
      {
        hold: false,
        date: new Date('2025-12-28T11:40:41.000Z'),
        movements: [{ id: null, account: { id: '4002222222222' }, invoice: { sum: 1.01, instrument: 'USD' }, sum: 2.89, fee: 0 }],
        merchant: null,
        comment: 'Пополнение наличными в ПВН'
      }
    ])
  })
})
