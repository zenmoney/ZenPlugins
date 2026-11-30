import { AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'
import { combineOnlineTransactions } from '../../../converters/online'

it('takes the credited USD amount from the matching card posting when the exchange document is empty (TRANSFER-003)', () => {
  const accounts = [
    { id: '1570010000000400', type: AccountType.ccard as const, title: 'Ընթացիկ հաշիվ AMD', instrument: 'AMD', syncIds: ['1570010000000400'], balance: 0 },
    { id: '1570010000000501', type: AccountType.ccard as const, title: 'Visa USD', instrument: 'USD', syncIds: ['1570010000000501'], balance: 0 }
  ]
  const history = [{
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
  }]
  const details = {
    '273eba9e-21dc-4df8-aa4b-6be1dd34150a': {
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
  }
  const online = [{
    accountId: '1570010000000501',
    cardId: '100000501',
    entries: [{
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
    }]
  }]
  const fromDate = new Date('2026-11-01T00:00:00.000Z')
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
  const transactions = convertTransactions(history, accounts, details, fromDate, undefined, {}, online)
  expect(transactions).toEqual(expected)
  expect(combineOnlineTransactions(history, transactions, online, accounts, fromDate).transactions).toEqual(expected)
})

it('keeps the exchange with an unresolved credited amount when no card posting is available', () => {
  const accounts = [
    { id: '1570010000000400', type: AccountType.ccard as const, title: 'Ընթացիկ հաշիվ AMD', instrument: 'AMD', syncIds: ['1570010000000400'], balance: 0 },
    { id: '1570010000000501', type: AccountType.ccard as const, title: 'Visa USD', instrument: 'USD', syncIds: ['1570010000000501'], balance: 0 }
  ]
  const history = [{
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
  }]
  const details = {
    '273eba9e-21dc-4df8-aa4b-6be1dd34150a': {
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
  }
  expect(convertTransactions(history, accounts, details, new Date('2026-11-01T00:00:00.000Z'))).toEqual([{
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
