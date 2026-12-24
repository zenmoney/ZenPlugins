import { adjustTransactions } from '../../../../../common/transactionGroupHandler'
import { ExtendedTransaction } from '../../../../../types/zenmoney'

const { convertTransaction, filterDuplicates } = jest.requireActual<{
  convertTransaction: (operation: unknown, accounts: unknown[]) => ExtendedTransaction
  filterDuplicates: (transactions: ExtendedTransaction[]) => ExtendedTransaction[]
}>('../../../converters')

// Report 284024, build 160. Complete operations with the statement accountId added by fetchTransactions.
// Public replacements cover account, card, terminal and payment identifiers.
it('keeps both posted P2P commissions without transaction IDs at their actual times', () => {
  const accounts = [{ id: 'BY00MTBK00000000000000000002', instrument: 'BYN', syncID: ['BY00MTBK00000000000000000002'] }]
  const operations = [
    {
      amount: '1.50',
      balance: '211.01',
      cardPan: null,
      curr: 'BYN',
      debitFlag: '0',
      description: 'Комиссия операции с использованием БПК МТБ (Р2Р)',
      error: null,
      operationDate: '2026-12-11',
      orderStatus: null,
      place: null,
      country: null,
      city: null,
      status: 'T',
      transAmount: '1.50',
      transDate: '2026-12-11 13:07:48',
      mcc: null,
      transactionId: null,
      rrn: null,
      approvalCode: null,
      accountId: 'BY00MTBK00000000000000000002'
    },
    {
      amount: '1.50',
      balance: '174.51',
      cardPan: null,
      curr: 'BYN',
      debitFlag: '0',
      description: 'Комиссия операции с использованием БПК МТБ (Р2Р)',
      error: null,
      operationDate: '2026-12-11',
      orderStatus: null,
      place: null,
      country: null,
      city: null,
      status: 'T',
      transAmount: '1.50',
      transDate: '2026-12-11 13:10:24',
      mcc: null,
      transactionId: null,
      rrn: null,
      approvalCode: null,
      accountId: 'BY00MTBK00000000000000000002'
    }
  ]
  const transactions = operations.map(operation => convertTransaction(operation, accounts))
  expect(filterDuplicates(transactions)).toEqual([{
    date: new Date('2026-12-11T13:07:48+03:00'),
    movements: [{ id: null, account: { id: 'BY00MTBK00000000000000000002' }, invoice: null, sum: -1.5, fee: 0 }],
    merchant: null,
    comment: 'Комиссия операции с использованием БПК МТБ (Р2Р)',
    hold: false
  }, {
    date: new Date('2026-12-11T13:10:24+03:00'),
    movements: [{ id: null, account: { id: 'BY00MTBK00000000000000000002' }, invoice: null, sum: -1.5, fee: 0 }],
    merchant: null,
    comment: 'Комиссия операции с использованием БПК МТБ (Р2Р)',
    hold: false
  }])
})

it('matches a posted own transfer when the second account credits it two seconds later', () => {
  const accounts = [
    { id: 'BY00MTBK00000000000000000001', instrument: 'BYN', syncID: ['BY00MTBK00000000000000000001'] },
    { id: 'BY00MTBK00000000000000000002', instrument: 'BYN', syncID: ['BY00MTBK00000000000000000002'] }
  ]
  const operations = [
    {
      amount: '200.00',
      balance: '1362.27',
      cardPan: '411111******0001',
      curr: 'BYN',
      debitFlag: '0',
      description: 'Списание при переводе в Интернет-банке в рамках одного клиента CB000001, номер счета , 14.12.2026',
      error: null,
      operationDate: '2026-12-14',
      orderStatus: null,
      place: 'MTB MOBILE BANK',
      country: 'BY',
      city: 'MINSK',
      status: 'T',
      transAmount: '200.00',
      transDate: '2026-12-13 10:48:24',
      mcc: '5399',
      transactionId: '1000000001',
      rrn: '100000000001',
      approvalCode: '100001',
      accountId: 'BY00MTBK00000000000000000001'
    },
    {
      amount: '200.00',
      balance: '234.19',
      cardPan: '422222******0002',
      curr: 'BYN',
      debitFlag: '1',
      description: 'Пополнение при переводе в Интернет-банке в рамках одного клиента CB000002, 14.12.2026',
      error: null,
      operationDate: '2026-12-14',
      orderStatus: null,
      place: 'MTB MOBILE BANK',
      country: 'BY',
      city: 'MINSK',
      status: 'T',
      transAmount: '200.00',
      transDate: '2026-12-13 10:48:26',
      mcc: '5399',
      transactionId: '1000000002',
      rrn: '100000000002',
      approvalCode: '100002',
      accountId: 'BY00MTBK00000000000000000002'
    }
  ]
  const transactions = operations.map(operation => convertTransaction(operation, accounts))
  const expected = [{
    date: new Date('2026-12-13T10:48:24+03:00'),
    movements: [
      { id: '1000000001', account: { id: 'BY00MTBK00000000000000000001' }, invoice: null, sum: -200, fee: 0 },
      { id: '1000000002', account: { id: 'BY00MTBK00000000000000000002' }, invoice: null, sum: 200, fee: 0 }
    ],
    merchant: null,
    comment: null,
    hold: false
  }]
  expect(adjustTransactions({ transactions: filterDuplicates(transactions) })).toEqual(expected)
  expect(adjustTransactions({ transactions: filterDuplicates([transactions[1], transactions[0]]) })).toEqual(expected)
  expect(adjustTransactions({ transactions: [transactions[1]] })).toEqual([{
    date: new Date('2026-12-13T10:48:26+03:00'),
    movements: [{ id: '1000000002', account: { id: 'BY00MTBK00000000000000000002' }, invoice: null, sum: 200, fee: 0 }],
    merchant: null,
    comment: null,
    hold: false
  }])
})
