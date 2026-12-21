import { ParsedStatement, StatementAmount, StatementRow } from './models'

// Parses the text that common/pdfUtils.parsePdf extracts from an IBT24
// "Выписка по платежному счёту" PDF. The text layer emits every table cell on
// its own lines: operation date, processing date, time, optional authorization
// code, wrapped description, two amount lines and, for card and bank app
// operations, the wrapped place cell. Page breaks add blank lines; the column
// header block is emitted once between rows.

const DATE = /^\d{2}\.\d{2}\.\d{4}$/
const TIME = /^\d{2}:\d{2}:\d{2}$/
const AUTH_CODE = /^\d{6}$/
const MONEY = '-?\\d{1,3}(?: \\d{3})*,\\d{2}'
const AMOUNT = new RegExp(`^(${MONEY}) ([A-Z]{3})$`)
const SUMMARY_LINE = new RegExp(`^(?:[A-Z]{3} ${MONEY} ){3}[A-Z]{3} ${MONEY}$`)
const SUMMARY_ITEM = new RegExp(`([A-Z]{3}) (${MONEY})`, 'g')
const ACCOUNT_NUMBER = /^Номер счета (\d{20})$/
const PERIOD = /^Период с (\d{2}\.\d{2}\.\d{4}) по (\d{2}\.\d{2}\.\d{4})$/
const FOOTER = /^Дата формирования выписки \d{2}\.\d{2}\.\d{4}$/
const TABLE_START = 'РАСШИФРОВКА ОПЕРАЦИЙ:'
const STATEMENT_TITLE = 'Выписка по платежному счёту'
const GENERATED_IN_APP = 'Сформировано в IBT24'

// Column header cells, emitted as separate lines between rows
const TABLE_HEADER_LINES = new Set([
  'ДАТА ОПЕРАЦИИ',
  'Описание операции',
  'Сумма в валюте',
  'операции',
  'Сумма в валюте счета',
  'Место совершения',
  'Дата обработки и код',
  'авторизации'
])

// The signatory name and position precede the footer line
const FOOTER_LINES = 3

export function parseStatement (text: string): ParsedStatement[] {
  const lines = text.replace(/РАСШИФРОВКА\s+ОПЕРАЦИЙ\s*:/g, TABLE_START).split('\n').map(line => line.trim())
  const tableStart = lines.indexOf(TABLE_START)
  if (tableStart < 0 || lines.includes(TABLE_START, tableStart + 1)) {
    assert(false, 'Unexpected IBT statement table marker count', {
      count: lines.filter(line => line === TABLE_START).length,
      hasTitle: lines.includes(STATEMENT_TITLE),
      hasOrigin: lines.includes(GENERATED_IN_APP),
      hasSummary: lines.some(line => SUMMARY_LINE.test(line))
    })
  }

  const header = lines.slice(0, tableStart)
  assert(header.includes(STATEMENT_TITLE), 'Unsupported IBT document: payment account statement title is missing')
  assert(header.includes(GENERATED_IN_APP), 'Unsupported IBT document: IBT24 origin line is missing')

  const accountNumber = matchSingle(header, ACCOUNT_NUMBER, 'account number')[1]
  const period = matchSingle(header, PERIOD, 'period')
  const summaryLine = matchSingle(header, SUMMARY_LINE, 'summary amounts')[0]
  const summaryAmounts = [...summaryLine.matchAll(SUMMARY_ITEM)].map(match => parseAmount(`${match[2]} ${match[1]}`))

  const rows = parseRows(lines.slice(tableStart + 1))

  return [{
    accountNumber,
    periodStart: period[1],
    periodEnd: period[2],
    summaryAmounts,
    rows
  }]
}

function matchSingle (lines: string[], pattern: RegExp, name: string): RegExpMatchArray {
  const matches = lines.map(line => line.match(pattern)).filter((match): match is RegExpMatchArray => match != null)
  assert(matches.length === 1, `Expected exactly one IBT statement ${name} line`, { count: matches.length })
  return matches[0]
}

function parseRows (lines: string[]): StatementRow[] {
  const body = lines.slice(0, footerStart(lines))
  const rows: StatementRow[] = []
  let i = 0
  while (i < body.length) {
    if (isCellBreak(body, i)) {
      i++
    } else {
      assert(isRowStart(body, i), 'Unexpected line in IBT statement rows', { rowCount: rows.length })
      const { row, next } = parseRow(body, i)
      rows.push(row)
      i = next
    }
  }
  return rows
}

// The statement ends with the signatory name, position and the generation date line
function footerStart (lines: string[]): number {
  const footer = lines.map((line, index) => ({ line, index })).filter(({ line }) => line !== '').slice(-FOOTER_LINES)
  assert(
    footer.length === FOOTER_LINES && FOOTER.test(footer[FOOTER_LINES - 1].line) &&
      !footer.some(({ line }) => DATE.test(line) || AMOUNT.test(line)),
    'Unexpected IBT statement footer'
  )
  return footer[0].index
}

function isRowStart (lines: string[], i: number): boolean {
  return DATE.test(lines[i]) && DATE.test(lines[i + 1] ?? '') && TIME.test(lines[i + 2] ?? '')
}

// Page breaks add blank lines and repeat the column header between rows
function isCellBreak (lines: string[], i: number): boolean {
  return lines[i] === '' || TABLE_HEADER_LINES.has(lines[i])
}

function parseRow (lines: string[], start: number): { row: StatementRow, next: number } {
  let i = start
  const take = (): string => {
    assert(i < lines.length, 'IBT statement row is truncated', { rowStart: start })
    return lines[i++]
  }

  const operationDate = take()
  const processingDate = take()
  const operationTime = take()
  assert(DATE.test(processingDate) && TIME.test(operationTime), 'Unexpected IBT statement row dates', { operationDate, processingDate, operationTime })

  let authCode: string | null = null
  if (AUTH_CODE.test(lines[i] ?? '')) {
    authCode = take()
  }

  const descriptionLines: string[] = []
  while (!AMOUNT.test(lines[i] ?? '')) {
    const line = take()
    assert(line !== '' && !DATE.test(line), 'IBT statement row has no amounts', { operationDate, operationTime })
    descriptionLines.push(line)
  }
  assert(descriptionLines.length > 0, 'IBT statement row has no description', { operationDate, operationTime })
  const description = joinWrappedLines(descriptionLines)

  const amounts: [StatementAmount, StatementAmount] = [parseAmount(take()), parseAmount(take())]

  // The optional place cell has no end marker: it lasts until the next row or a page break
  const placeLines: string[] = []
  while (i < lines.length && !isCellBreak(lines, i) && !isRowStart(lines, i)) {
    placeLines.push(take())
  }
  const place = placeLines.length > 0 ? joinWrappedLines(placeLines) : null

  return {
    row: { operationDate, operationTime, processingDate, authCode, description, amounts, place },
    next: i
  }
}

// Cells wrap at spaces, except long identifiers, which wrap after a hyphen inside a word
// (a spaced separator such as "Visa *0000 --" keeps its space)
function joinWrappedLines (lines: string[]): string {
  let text = ''
  for (const line of lines) {
    text += text === '' || /[^\s-]-$/.test(text) ? line : ` ${line}`
  }
  return decodeHtmlEntities(text.replace(/\s+/g, ' ').trim())
}

// The text layer keeps HTML entities, observed: 'банка &quot;Т-Банк&quot;'
function decodeHtmlEntities (text: string): string {
  return text.replace(/&(quot|amp|lt|gt|apos|#39);/g, (_entity, name: string) => HTML_ENTITIES[name])
}

const HTML_ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", '#39': "'" }

function parseAmount (text: string): StatementAmount {
  const match = text.match(AMOUNT)
  assert(match != null, 'Unexpected IBT statement amount', { text })
  const [, value, instrument] = match
  const sum = Number(value.replace(/ /g, '').replace(',', '.'))
  assert(Number.isFinite(sum), 'Unexpected IBT statement amount', { text })
  return { sum, instrument }
}
