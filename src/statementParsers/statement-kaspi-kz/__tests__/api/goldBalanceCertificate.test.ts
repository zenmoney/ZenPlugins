import { parseSinglePdfString } from '../../parser'
import { convertPdfStatementAccount } from '../../converters/accounts'
import { convertPdfStatementTransaction } from '../../converters/transactions'
import statement from './goldBalanceCertificate.json'

// mail_inbound 241454, Kaspi build 290. Complete extracted PDF text with personal identifiers replaced.
test('imports the closing balance and all transactions in the balance certificate annex', () => {
  assert(typeof statement === 'string', 'Expected statement text')
  const { account, transactions } = parseSinglePdfString(statement, 'statement')
  expect(account).toEqual({
    balance: 43580.52,
    id: 'KZ00722C000000000001',
    instrument: 'KZT',
    title: 'Kaspi Gold *1001',
    date: '2026-11-29T00:00:00.000',
    type: 'gold',
    startDate: null,
    startBalance: null,
    capitalization: null,
    endDate: null
  })
  const card = convertPdfStatementAccount(account)
  const converted = transactions.flatMap(row => {
    const parsed = convertPdfStatementTransaction(row, card)
    return parsed === null ? [] : [parsed.transaction]
  })
  expect(converted).toHaveLength(662)
  // Net card movements reconcile the opening and closing balances printed in the annex.
  const net = converted.reduce((sum: number, row) => {
    const amount = row.movements[0].sum
    assert(typeof amount === 'number', 'Expected a card movement amount')
    return sum + Math.round(amount * 100)
  }, 0)
  expect(net).toBe(4358052 - 1241615)
  expect(converted).toContainEqual({
    date: new Date(2026, 6, 22),
    hold: false,
    comment: null,
    merchant: { fullTitle: 'PADDLE.NET* STATSNET', mcc: null, location: null },
    movements: [{
      id: null,
      account: { id: 'KZ00722C000000000001' },
      sum: -7097.85,
      invoice: { sum: -15, instrument: 'USD' },
      fee: 0
    }]
  })
  expect(transactions.filter(row => row.description === 'Кредит Наличными')).toHaveLength(21)
})
