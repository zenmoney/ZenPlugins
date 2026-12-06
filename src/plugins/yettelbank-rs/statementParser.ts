import { ParsedStatement, StatementProductKind, StatementRow, StatementTermDeposit } from './models'

const AMOUNT = '-?\\d{1,3}(?:\\.\\d{3})*,\\d{2}'
const DATE = '\\d{2}\\.\\d{2}\\.\\d{4}'

function parseAmount (text: string): number {
  return Number(text.replace(/\./g, '').replace(',', '.'))
}

function parseDate (text: string): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text)
  assert(match !== null, 'Unexpected date format in Yettel statement', text)
  return `${match[3]}-${match[2]}-${match[1]}`
}

function round (value: number): number {
  return Math.round(value * 100) / 100
}

export function isYettelStatement (text: string): boolean {
  return text.includes('Yettel Bank ad Beograd') && /\bIZVOD\b/.test(text)
}

function parseKind (productTitle: string): StatementProductKind {
  if (/^Multivalutni ra[cč]un/i.test(productTitle)) {
    return 'current'
  }
  if (/o[rř]o[cč]ena\s+[sš]tednja/i.test(productTitle)) {
    return 'termDeposit'
  }
  if (/[sš]tednja\s+po\s+vi[dđ]enju/i.test(productTitle)) {
    return 'savings'
  }
  throw new Error(`Unknown Yettel product: ${productTitle}`)
}

function parseTermDeposit (section: string): StatementTermDeposit {
  const term = /Period orocenja:\s*(\d+)\s*M\b/.exec(section)
  const open = new RegExp(`Datum orocenja:\\s*(${DATE})`).exec(section)
  const maturity = new RegExp(`Datum dospeca:\\s*(${DATE})`).exec(section)
  const rate = /Primenjena NKS:\s*konformna\s+(\d+(?:\.\d+)?)\s*%/.exec(section)
  assert(term !== null && open !== null && maturity !== null && rate !== null, 'Cannot parse term deposit terms in Yettel statement')
  return {
    openDate: parseDate(open[1]),
    maturityDate: parseDate(maturity[1]),
    termMonths: Number(term[1]),
    interestRate: Number(rate[1])
  }
}

function parseRows (section: string): StatementRow[] {
  const rowRegexp = new RegExp(
    `^(\\d+) (.+?)[ \\t]*\\n[ \\t]*Ref\\. \\[(\\d+)\\][ \\t]*\\n(${DATE}) (${DATE}) (${AMOUNT}) (${AMOUNT}) (${AMOUNT})[ \\t]*$`,
    'gm'
  )
  return [...section.matchAll(rowRegexp)].map(match => ({
    index: Number(match[1]),
    description: match[2].trim(),
    ref: match[3],
    bookingDate: parseDate(match[4]),
    valueDate: parseDate(match[5]),
    outcome: parseAmount(match[6]),
    income: parseAmount(match[7]),
    balance: parseAmount(match[8])
  }))
}

function parseSection (section: string): ParsedStatement {
  const accountNumber = /^Broj računa:\s+(\d+)/m.exec(section)?.[1]
  const currency = /^Izvod po valuti:\s+([A-Z]{3})/m.exec(section)?.[1]
  const period = new RegExp(`^Promet za period:\\s+${DATE}\\s+-\\s+(${DATE})`, 'm').exec(section)?.[1]
  const productTitle = /^[ \t]*((?:Multivalutni|Dinarska|Devizna)[^\n]*?)[ \t]*$/m.exec(section)?.[1]
  assert(accountNumber !== undefined && currency !== undefined && period !== undefined && productTitle !== undefined,
    'Cannot parse account header in Yettel statement')

  const opening = new RegExp(`Prethodno stanje\\s+${DATE} ${DATE} ${AMOUNT} ${AMOUNT} (${AMOUNT})`).exec(section)
  const closing = new RegExp(`Novo stanje\\s+${DATE} ${DATE} (${AMOUNT}) (${AMOUNT}) (${AMOUNT})`).exec(section)
  assert(opening !== null && closing !== null, 'Cannot parse opening/closing balance in Yettel statement')

  const kind = parseKind(productTitle)
  const rows = parseRows(section)

  // The statement prints running balances and totals, so a misread layout cannot go unnoticed.
  let balance = parseAmount(opening[1])
  let outcome = 0
  let income = 0
  rows.forEach((row, i) => {
    assert(row.index === i + 1, 'Unexpected row sequence in Yettel statement', row.index)
    balance = round(balance - row.outcome + row.income)
    assert(balance === row.balance, 'Running balance mismatch in Yettel statement', row.index)
    outcome += row.outcome
    income += row.income
  })
  assert(balance === parseAmount(closing[3]), 'Closing balance mismatch in Yettel statement')
  assert(round(outcome) === parseAmount(closing[1]) && round(income) === parseAmount(closing[2]), 'Turnover mismatch in Yettel statement')

  return {
    accountNumber,
    currency,
    kind,
    productTitle,
    periodEnd: parseDate(period),
    openingBalance: parseAmount(opening[1]),
    closingBalance: parseAmount(closing[3]),
    termDeposit: kind === 'termDeposit' ? parseTermDeposit(section) : null,
    rows
  }
}

// One PDF describes several accounts: every `Broj računa:` starts a new account/currency section.
export function parseStatement (text: string): ParsedStatement[] {
  const starts = [...text.matchAll(/^Broj računa:/gm)].map(match => match.index as number)
  assert(starts.length > 0, 'No accounts found in Yettel statement')
  return starts.map((start, i) => parseSection(text.slice(start, starts[i + 1] ?? text.length)))
}
