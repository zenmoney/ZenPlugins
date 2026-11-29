import { Account, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'
import { combineOnlineTransactions } from '../../../converters/online'

const amdAccount: Account = { id: '1570010000000400', type: AccountType.ccard, title: 'Ընթացիկ հաշիվ AMD', instrument: 'AMD', syncIds: ['1570010000000400'], balance: 0 }
const usdCardAccount: Account = { id: '1570010000000501', type: AccountType.ccard, title: 'Visa USD', instrument: 'USD', syncIds: ['1570010000000501'], balance: 0 }
const fromDate = new Date('2026-11-01T00:00:00.000Z')

/** Observed AMD to USD exchange whose transaction detail carries an empty document. */
const history = {
  swiftPayment: null,
  processedOperationId: '6080f222-34f5-4923-a2b2-723bb2d76d1f',
  status: 'APPROVED',
  settledAmount: { currency: 'AMD', value: 95062.5 },
  domesticAmount: { currency: 'AMD', value: 95062.5 },
  transactionAmount: { currency: 'AMD', value: 95062.5 },
  transactionType: 'exchange',
  beneficiaryName: 'Պետրոսյան Պետրոս Պետրոսի',
  debitAccountNumber: '1570010000000400',
  creditAccountNumber: '1570010000000501',
  flowDirection: 'EXPENSE',
  details: 'Transfer of own funds',
  sourceSystem: 'my-ameria',
  settledDate: 1795509697000,
  transactionDate: 1795509697000,
  additionalInfo: null,
  transactionId: '273eba9e-21dc-4df8-aa4b-6be1dd34150a',
  id: '273eba9e-21dc-4df8-aa4b-6be1dd34150a',
  workflowCode: 'exchange',
  date: '24 նոյեմբերի',
  year: '2026',
  month: 'նոյեմբեր'
}
const detail = {
  id: '273eba9e-21dc-4df8-aa4b-6be1dd34150a',
  operationDate: '2026-11-24T08:41:37.000Z',
  beneficiaryName: 'Պետրոսյան Պետրոս Պետրոսի',
  beneficiaryAddress: null,
  debitAccountNumber: '1570010000000400',
  creditAccountNumber: '1570010000000501',
  details: 'Transfer of own funds',
  amount: { currency: 'AMD', amount: 95062.5 },
  accountingType: 'DEBIT',
  transactionType: 'exchange',
  state: 'APPROVED',
  transactionSwiftDetails: null,
  additionalInfo: { processedOperationId: '6080f222-34f5-4923-a2b2-723bb2d76d1f' },
  transactionInfo: null,
  operationDateFormatted: '24th November 2026',
  isCopyAvailable: false,
  document: []
}
/** Observed settled USD card credit posted at the same second as the exchange debit. */
const cardCredit = {
  id: '284716',
  transactionType: 'account:credit',
  accountingType: 'CREDIT',
  state: 'SETTLED',
  amount: { currency: 'USD', amount: 250 },
  correspondentAccountNumber: '1570010000000501',
  correspondentAccountName: '',
  details: 'AMERIABANK API GATE 2 EXAMPLE STR. CITYONE ARM',
  operationDate: '2026-11-24T08:41:37.000Z',
  workflowCode: 'account:credit',
  date: '24 նոյեմբերի',
  year: '2026',
  month: 'նոյեմբեր'
}

it('takes the credited USD amount from the matching card posting when the exchange document is empty (TRANSFER-003)', () => {
  const online = [{ accountId: usdCardAccount.id, cardId: '100000501', entries: [cardCredit] }]
  const accounts = [amdAccount, usdCardAccount]
  const transactions = convertTransactions([history], accounts, { [detail.id]: detail }, fromDate, undefined, {}, online)
  const expected = [{
    date: new Date('2026-11-24T08:41:37.000Z'),
    hold: false,
    movements: [
      { id: '273eba9e-21dc-4df8-aa4b-6be1dd34150a:1570010000000400', account: { id: '1570010000000400' }, sum: -95062.5, fee: 0, invoice: null },
      { id: '273eba9e-21dc-4df8-aa4b-6be1dd34150a:1570010000000501', account: { id: '1570010000000501' }, sum: 250, fee: 0, invoice: null }
    ],
    merchant: null,
    comment: 'Transfer of own funds'
  }]
  expect(transactions).toEqual(expected)
  expect(combineOnlineTransactions([history], transactions, online, accounts, fromDate).transactions).toEqual(expected)
})

it('keeps the exchange with an unresolved credited amount when no card posting is available', () => {
  expect(convertTransactions([history], [amdAccount, usdCardAccount], { [detail.id]: detail }, fromDate)).toEqual([{
    date: new Date('2026-11-24T08:41:37.000Z'),
    hold: false,
    movements: [
      { id: '273eba9e-21dc-4df8-aa4b-6be1dd34150a:1570010000000400', account: { id: '1570010000000400' }, sum: -95062.5, fee: 0, invoice: null },
      { id: '273eba9e-21dc-4df8-aa4b-6be1dd34150a:1570010000000501', account: { id: '1570010000000501' }, sum: null, fee: 0, invoice: { sum: 95062.5, instrument: 'AMD' } }
    ],
    merchant: null,
    comment: 'Transfer of own funds'
  }])
})
