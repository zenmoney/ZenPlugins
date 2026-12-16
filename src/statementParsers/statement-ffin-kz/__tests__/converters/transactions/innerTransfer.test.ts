import { AccountType } from '../../../../../types/zenmoney'
import { convertPdfStatementTransaction } from '../../../converters/transactions'
import { getOwnAccountTransferRate, mergeOwnAccountTransfers } from '../../../transferCleanup'

it('preserves the full KZT amount and the existing movement ID for a transfer above one million', () => {
  // Freedom Bank card statements, 27 and 29 Nov 2026, page 15, and the 27 Nov ffin-kz log.
  // PDF preprocessing removed the first thousands separator. Account identifiers are anonymized.
  const account = {
    balance: 3394.3,
    id: 'KZ00000B000000001KZT',
    instrument: 'KZT',
    title: 'Deposit Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['1234']
  }
  const transaction = {
    hold: false,
    date: '2026-11-05T00:00:00.000',
    originalAmount: '-1003,293.23 KZT',
    amount: '-1003,293.23',
    description: 'Между своими счетами',
    statementUid: 'statement-uid',
    originString: '05.11.2026 -1,003,293.23 ₸ KZT Перевод Между своими счетами'
  }

  expect(convertPdfStatementTransaction(transaction, account)).toEqual({
    statementUid: 'statement-uid',
    transaction: {
      comment: null,
      movements: [
        {
          id: 'e3a7d862ac99',
          account: { id: 'KZ00000B000000001KZT' },
          invoice: null,
          sum: -1003293.23,
          fee: 0
        }
      ],
      hold: false,
      date: new Date('2026-11-05T00:00:00.000'),
      merchant: null
    }
  })
})

it('groups the printed KZT debit and USD credit of an own-account exchange', () => {
  // Freedom Bank card statement, 27 Nov 2026, pages 7 and 21. Account identifiers are anonymized.
  const creditAccount = {
    balance: 3394.3,
    id: 'KZ00000B000000001KZT',
    instrument: 'KZT',
    title: 'Deposit Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['1234']
  }
  const debitAccount = {
    balance: 0,
    id: 'KZ00000B000000002KZT',
    instrument: 'KZT',
    title: 'Super Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['5678']
  }
  const debitSource = {
    hold: false,
    date: '2026-11-16T00:00:00.000',
    originalAmount: '-500000.00 KZT',
    amount: '-500000.00',
    description: 'Между своими счетами',
    statementUid: 'super-statement',
    originString: '16.11.2026 -500,000.00 ₸ KZT Перевод Между своими счетами'
  }
  const creditSource = {
    hold: false,
    date: '2026-11-16T00:00:00.000',
    originalAmount: '+1114.83 USD',
    amount: '+1114.83',
    description: 'Между своими счетами по курсу 448.5',
    statementUid: 'deposit-statement',
    originString: '16.11.2026 +1,114.83 $ USD Пополнение Между своими счетами по курсу 448.5'
  }

  const debit = convertPdfStatementTransaction(debitSource, debitAccount)
  const credit = convertPdfStatementTransaction(creditSource, creditAccount)
  expect(debit).toEqual({
    statementUid: 'super-statement',
    transaction: {
      hold: false,
      date: new Date('2026-11-16T00:00:00.000'),
      comment: null,
      merchant: null,
      movements: [{ id: 'caa77a5e1173', account: { id: 'KZ00000B000000002KZT' }, invoice: null, sum: -500000, fee: 0 }]
    }
  })
  expect(credit).toEqual({
    statementUid: 'deposit-statement',
    transaction: {
      hold: false,
      date: new Date('2026-11-16T00:00:00.000'),
      comment: null,
      merchant: null,
      movements: [{ id: '002e266dfc9c', account: { id: 'KZ00000B000000001KZT' }, invoice: { sum: 1114.83, instrument: 'USD' }, sum: null, fee: 0 }]
    }
  })
  if (debit === null || credit === null) throw new Error('Expected both converted exchange rows')

  expect(mergeOwnAccountTransfers([
    { rowFingerprint: debitSource.originString, ownTransferRate: getOwnAccountTransferRate(debitSource.description), transaction: debit.transaction },
    { rowFingerprint: creditSource.originString, ownTransferRate: getOwnAccountTransferRate(creditSource.description), transaction: credit.transaction }
  ], [debitAccount, creditAccount])).toEqual([{
    hold: false,
    date: new Date('2026-11-16T00:00:00.000'),
    comment: null,
    merchant: null,
    movements: [
      { id: 'caa77a5e1173', account: { id: 'KZ00000B000000002KZT' }, invoice: null, sum: -500000, fee: 0 },
      { id: '002e266dfc9c', account: { id: 'KZ00000B000000001KZT' }, invoice: { sum: 1114.83, instrument: 'USD' }, sum: null, fee: 0 }
    ]
  }])
})

it('imports the booked tenge credit when the statement prints a zero rate', () => {
  // Report 243318, build 80. The statement contains only the credit side.
  const credit = {
    hold: false,
    date: '2026-11-18T00:00:00.000',
    originalAmount: '+4405.00 KZT',
    amount: '+4405.00',
    description: 'Между своими счетами по курсу 0',
    statementUid: 'statement-uid',
    originString: '18.11.2026 +4,405.00 ₸ KZT Пополнение Между своими счетами по курсу 0'
  }
  expect(convertPdfStatementTransaction(credit, { id: 'KZ00000B000000001KZT', instrument: 'KZT', type: 'ccard' })).toEqual({
    statementUid: 'statement-uid',
    transaction: {
      hold: false,
      date: new Date('2026-11-18T00:00:00.000'),
      comment: null,
      merchant: null,
      movements: [{ id: '2583a5b8a755', account: { id: 'KZ00000B000000001KZT' }, invoice: null, sum: 4405, fee: 0 }]
    }
  })
  expect(getOwnAccountTransferRate(credit.description)).toBeNull()
})
