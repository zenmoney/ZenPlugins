import { AccountType } from '../../../../../types/zenmoney'
import { convertCardTransaction, convertStatementTransaction } from '../../../converters'
import { mergeTransactions } from '../../../mergeTransactions'

// Report 244460, build 27. Card history and statement records for the same refund.
it('reconciles the numeric BYN card refund with the booked refund', () => {
  const account = {
    id: 'card-1',
    type: AccountType.ccard as const,
    title: 'Visa Classic "Карта плюс" BYN SV',
    instrument: 'BYN',
    balance: 59.98,
    syncIds: ['BY00ZEPT00000000000000000000', '0000000000001', '1234']
  }
  const history = convertCardTransaction({
    effectiveDate: '2026-11-22T12:52:16',
    transacName: 'EPOS RETURN OR REFUND',
    amount: '24.71',
    currencyIso: '933',
    cardAcceptor: 'OZON',
    repeatable: false,
    transOperType: 'credit',
    transMcc: 'МСС5262'
  }, account)
  expect(history).toEqual({
    hold: null,
    date: new Date('2026-11-22T09:52:16Z'),
    comment: null,
    merchant: { fullTitle: 'OZON', mcc: 5262, location: null },
    movements: [{ id: 'fafda863fadeb59525e8aeaf3d903406', account: { id: 'card-1' }, fee: 0, invoice: null, sum: 24.71 }]
  })

  const statementSource = {
    transactionDate: '2026-11-22T00:00:00',
    balanceDate: '2026-11-24',
    operationName: 'Отмена покупки (другие банки)',
    operationSum: '24.71',
    transactionSum: '24.71',
    transactionCurrency: '933',
    transactionCurrencyISO: 'BYN',
    operationSign: 1 as const,
    operationCurrency: '933',
    operationCurrencyIso: 'BYN',
    corrMFO: 'ZEPTBY2X',
    cardPAN: '4405********1234',
    merchant: 'BLR https://www.o',
    terminalLocation: 'OZON',
    purpose: 'Списание денежных средств по картам <БелКарт> Банка согласно отчетам ОАО <Банковский процессинговый центр> от 24/11/2026',
    MCC: 'MCC 5262'
  }
  const statement = convertStatementTransaction(statementSource, account)
  expect(statement).toEqual({
    hold: null,
    date: new Date('2026-11-21T21:00:00Z'),
    comment: null,
    merchant: { title: 'OZON', mcc: 5262, country: 'BLR', city: null, location: null },
    movements: [{ id: '74a524c222c3595403288fa33dd976da', account: { id: 'card-1' }, fee: 0, invoice: null, sum: 24.71 }]
  })
  expect(mergeTransactions([history], [statement])).toEqual([{
    hold: null,
    date: new Date('2026-11-21T21:00:00Z'),
    comment: null,
    merchant: { title: 'OZON', mcc: 5262, country: 'BLR', city: null, location: null },
    movements: [{ id: '749a8c8e5449d434e555890b586555aa', account: { id: 'card-1' }, fee: 0, invoice: null, sum: 24.71 }]
  }])
})
