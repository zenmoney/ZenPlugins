import { ParsedStatement, StatementOperation } from './models'

const TABLE_HEADER = 'Дата и время транзакции Id операции Тип платежа Приход Расход Остаток после операции Валюта операции Детали операции (контрагент)'
const MONEY = '-?\\d+(?:[.,]\\d{1,2})?'
const ROW_START = /(?:^| )(?=\d{2}\.\d{2}\.\d{4} \d{2}:\d{2} \d+ )/u

interface ExtractedRow extends Omit<StatementOperation, 'amount'> {
  amounts: number[]
}

function parseDay (value: string): string {
  const [day, month, year] = value.split('.')
  const iso = `${year}-${month}-${day}`
  const date = new Date(iso)
  assert(Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso), 'Invalid date in wallet statement')
  return iso
}

// Account reconciliation uses integer kopecks.
function parseMoney (value: string): number {
  const cents = Math.round(Number(value.replace(',', '.')) * 100)
  assert(Number.isSafeInteger(cents), 'Invalid amount in wallet statement')
  return cents
}

function parseRow (text: string, periodStart: string, periodEnd: string): ExtractedRow {
  const match = new RegExp(
    `^(\\d{2}\\.\\d{2}\\.\\d{4}) (\\d{2}:\\d{2}) (\\d+) (.+?) ((?:${MONEY} ){1,2})(${MONEY}) BYN(?: (.*))?$`, 'u'
  ).exec(text)
  assert(match !== null, 'Invalid operation row in wallet statement')
  const [, day, time, id, type, amounts, balance, details = ''] = match
  const isoDay = parseDay(day)
  assert(isoDay >= periodStart && isoDay <= periodEnd, 'Operation date outside wallet statement period')
  const date = new Date(`${isoDay}T${time}:00+03:00`)
  assert(Number.isFinite(date.getTime()) && time < '24:00', 'Invalid operation time in wallet statement')
  return {
    id,
    date,
    type: type.replace(/ \/(?=услуг$)/u, '/'),
    details,
    amounts: amounts.trim().split(' ').map(parseMoney),
    balance: parseMoney(balance)
  }
}

function reconcileRows (
  rows: ExtractedRow[],
  openingBalance: number,
  closingBalance: number,
  income: number,
  expense: number
): StatementOperation[] | null {
  let balance = openingBalance
  let totalIncome = 0
  let totalExpense = 0
  const operations: StatementOperation[] = []
  for (const { amounts, ...row } of rows) {
    const amount = row.balance - balance
    const columnsMatch = amounts.length === 1
      ? amounts[0] === Math.abs(amount)
      : amounts[0] === Math.max(amount, 0) && amounts[1] === Math.max(-amount, 0)
    if (amount === 0 || !columnsMatch) {
      return null
    }
    operations.push({ ...row, amount })
    balance = row.balance
    totalIncome += Math.max(amount, 0)
    totalExpense += Math.max(-amount, 0)
  }
  return balance === closingBalance && totalIncome === income && totalExpense === expense ? operations : null
}

export function parseStatement (content: string): ParsedStatement[] {
  const text = content.replace(/\s+/gu, ' ').trim()
  const heading = /ОАО "Белинвестбанк" Выписка по операциям электронного кошелька (BY\d{2}[A-Z0-9]{24}) .+? за период с (\d{2}\.\d{2}\.\d{4}) по (\d{2}\.\d{2}\.\d{4}) Валюта кошелька: BYN Дата открытия кошелька: \d{4}-\d{2}-\d{2} Остаток на начало периода: /u.exec(text)
  assert(heading !== null, 'Invalid wallet statement heading')
  const [, walletNumber, start, end] = heading
  const periodStart = parseDay(start)
  const periodEnd = parseDay(end)
  assert(periodStart <= periodEnd, 'Invalid wallet statement period')

  const [opening, ...tableParts] = text.slice(heading.index + heading[0].length).split(TABLE_HEADER)
  const openingBalanceMatch = new RegExp(`^(${MONEY}) BYN $`, 'u').exec(opening)
  assert(openingBalanceMatch !== null && tableParts.length > 0, 'Missing opening balance or operation table in wallet statement')
  const openingBalance = parseMoney(openingBalanceMatch[1])

  const table = tableParts.join(' ').replace(/ +/gu, ' ').trim()
  const totals = new RegExp(`(?:^| )Итого обороты за период (${MONEY}) (${MONEY}) BYN Остаток на конец периода (${MONEY}) BYN$`, 'u').exec(table)
  assert(totals !== null, 'Missing or invalid totals in wallet statement')
  const [, rawIncome, rawExpense, rawClosingBalance] = totals
  const income = parseMoney(rawIncome)
  const expense = parseMoney(rawExpense)
  const closingBalance = parseMoney(rawClosingBalance)

  const rows = table.slice(0, totals.index).trim().split(ROW_START)
    .filter(row => row !== '')
    .map(row => parseRow(row, periodStart, periodEnd))
  assert(new Set(rows.map(row => row.id)).size === rows.length, 'Duplicate operation ID in wallet statement')

  // PDF text extraction omits empty cells, so check each amount against the
  // running balance and both statement totals before assigning its direction.
  const forward = reconcileRows(rows, openingBalance, closingBalance, income, expense)
  const backward = reconcileRows([...rows].reverse(), openingBalance, closingBalance, income, expense)?.reverse()
  assert(forward === null || backward === undefined || forward.every((row, index) => row.amount === backward[index].amount),
    'Ambiguous operation order in wallet statement')
  const operations = forward ?? backward
  assert(operations !== undefined, 'Wallet statement operations do not reconcile with its balances and totals')
  return [{ walletNumber, currency: 'BYN', periodStart, periodEnd, openingBalance, closingBalance, operations }]
}
