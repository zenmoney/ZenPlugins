import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

// Complete statement operations, anonymized; see fixtures/provenance.md.
describe('expenses', () => {
  const current: AccountOrCard = { id: '200033333333', type: AccountType.checking, title: 'BYN Текущий счет', instrument: 'BYN', syncIds: ['BY30AEBK3014R030033333333333'], balance: 0 }
  const bynCard: AccountOrCard = { id: '4002222222222', type: AccountType.ccard, title: 'Visa Virtuon, BYN SV', instrument: 'BYN', syncIds: ['BY50AEBK3014R030022222222222', '4***********1234'], balance: 0 }
  const usdCard: AccountOrCard = { id: '3021111111111', type: AccountType.ccard, title: 'Дебетовые БПК, USD SV', instrument: 'USD', syncIds: ['BY66AEBK3014R030011111111111'], balance: 0 }

  // The customer sends these payments to their own card at another bank, but the statement names only the bank's
  // payment service: `OPLATA USLUG - NEO` also appears on incoming top-ups and is not the recipient.
  it('converts a payment through the bank\'s services without a merchant', () => {
    const operations = [{
      operationName: 'Оплата услуг Нео Банк Азия (физ. лица)',
      operationPlace: 'OPLATA USLUG - NEO',
      merchantId: '2600001',
      transactionAuthCode: '825370',
      transactionDate: 1795414402000,
      operationDate: 1795169750000,
      mcc: '4900',
      transactionAmount: 9517.63,
      transactionCurrency: '933',
      operationAmount: 9517.63,
      operationCurrency: '933',
      operationSign: '-1',
      actionGroup: 1802,
      operationClosingBalance: 0,
      cardPAN: '4374880000001234',
      operationCode: 3
    }]

    expect(convertTransactions(operations, bynCard)).toEqual([{
      hold: false,
      date: new Date('2026-11-20T10:15:50.000Z'),
      movements: [{ id: null, account: { id: '4002222222222' }, invoice: null, sum: -9517.63, fee: 0 }],
      merchant: null,
      comment: 'Оплата услуг Нео Банк Азия (физ. лица)'
    }])
  })

  // Fees for crediting incoming payments are separate operations in the same second as the credit; they are kept
  // as their own expenses and are not attached to the credit.
  it('converts a fee charged after a credit of the current account', () => {
    const operations = [{
      accountType: '5',
      concreteType: '5',
      accountNumber: '200033333333',
      operationName: 'Списано вознаграждение банку',
      transactionDate: 1795162420000,
      operationDate: 1795162420000,
      transactionAmount: 28.8,
      transactionCurrency: '933',
      operationAmount: 28.8,
      operationCurrency: '933',
      operationSign: '-1',
      actionGroup: 2,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 9517.63,
      operationCode: 15301
    }]

    expect(convertTransactions(operations, current)).toEqual([{
      hold: false,
      date: new Date('2026-11-20T08:13:40.000Z'),
      movements: [{ id: null, account: { id: '200033333333' }, invoice: null, sum: -28.8, fee: 0 }],
      merchant: null,
      comment: 'Списано вознаграждение банку'
    }])
  })

  it('converts fees for crediting payments to the USD card account', () => {
    const operations = [
      {
        operationName: 'Зачисление по международному переводу (Комиссия за зачисление по международному переводу)',
        transactionDate: 1737551064000,
        operationDate: 1737551064000,
        transactionAmount: 5.94,
        transactionCurrency: '840',
        operationAmount: 5.94,
        operationCurrency: '840',
        operationSign: '-1',
        actionGroup: 2,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 9062.54,
        operationCode: 15301
      },
      {
        operationName: 'Зачисление доп. взноса с транзитного счета (Комиссия за зачисление с транзитного счета)',
        transactionDate: 1706016575000,
        operationDate: 1706016575000,
        transactionAmount: 89.9,
        transactionCurrency: '840',
        operationAmount: 89.9,
        operationCurrency: '840',
        operationSign: '-1',
        actionGroup: 2,
        clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
        operationClosingBalance: 9300.83,
        operationCode: 15301
      }
    ]

    expect(convertTransactions(operations, usdCard)).toEqual([
      {
        hold: false,
        date: new Date('2025-01-22T13:04:24.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: -5.94, fee: 0 }],
        merchant: null,
        comment: 'Зачисление по международному переводу (Комиссия за зачисление по международному переводу)'
      },
      {
        hold: false,
        date: new Date('2024-01-23T13:29:35.000Z'),
        movements: [{ id: null, account: { id: '3021111111111' }, invoice: null, sum: -89.9, fee: 0 }],
        merchant: null,
        comment: 'Зачисление доп. взноса с транзитного счета (Комиссия за зачисление с транзитного счета)'
      }
    ])
  })
})
