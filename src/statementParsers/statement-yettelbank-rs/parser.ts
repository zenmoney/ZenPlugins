import { ParsedStatement, ParsedStatementAccount, ParsedStatementAccountKind, ParsedStatementTransaction, ParsedTermDeposit } from './models'

function fixEncoding (text: string): string {
  return text.replace(/ÄŚ/g, 'Č')
}

function unwrapOriginalCurrency (text: string): string {
  return text.replace(/(Originalna valuta\s*:)[ \t]*\n\s*([A-Z]{3})\b/g, '$1 $2')
}

const AMOUNT = '-?[\\d.]+,\\d{2}'
const DATE = '\\d{2}\\.\\d{2}\\.\\d{4}'

const AMOUNT_LINE = new RegExp(`^(${DATE})\\s+(${DATE})\\s+(${AMOUNT})\\s+(${AMOUNT})\\s+(${AMOUNT})$`)
const DESCRIPTION_LINE = /^(\d+)\s+(.+?)$/
const PAGE_FOOTER = /^\d+\s+od\s+\d+$/
const REF_LINE = new RegExp(`^Ref\\. \\[(\\d+)\\](?:\\s+Originalni iznos\\s*:\\s*(${AMOUNT})\\s+Originalna valuta\\s*:\\s*([A-Z]{3}))?`)

function parseSerbianAmount (raw: string): number {
  const value = Number(raw.replace(/\./g, '').replace(',', '.'))
  if (!isFinite(value)) {
    throw new Error(`cannot parse amount "${raw}"`)
  }
  return value
}

function parseDmyToIso (raw: string): string {
  const [, d, m, y] = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw) ?? []
  if (d === undefined) {
    throw new Error(`cannot parse date "${raw}"`)
  }
  return `${y}-${m}-${d}`
}

function extractField (text: string, label: RegExp): string | null {
  return label.exec(text)?.[1]?.trim() ?? null
}

function toLines (text: string): string[] {
  return text.split('\n').map(line => line.trim()).filter(line => line !== '')
}

function parseClosingBalance (lines: string[]): number | null {
  const index = lines.lastIndexOf('Novo stanje')
  if (index === -1) {
    return null
  }
  for (let j = index + 1; j < lines.length && j <= index + 4; j++) {
    const match = AMOUNT_LINE.exec(lines[j])
    if (match !== null) {
      return parseSerbianAmount(match[5])
    }
  }
  return null
}

const PRODUCT_LINE = /^(?:Multivalutni|Dinarska|Devizna)\b/

function parseProductName (lines: string[]): string | null {
  const index = lines.findIndex(line => line.startsWith('Datum izvoda:'))
  const candidate = index > 0 ? lines[index - 1] : undefined
  if (candidate !== undefined && !AMOUNT_LINE.test(candidate) && !/^\d/.test(candidate)) {
    return candidate
  }
  // Only the first page carries `Datum izvoda`; other sections print the product in the page footer.
  return lines.find(line => PRODUCT_LINE.test(line)) ?? null
}

function parseKind (productName: string | null): ParsedStatementAccountKind {
  if (productName !== null && /oro[cč]ena\s+[sš]tednja/i.test(productName)) {
    return 'termDeposit'
  }
  if (productName !== null && /[sš]tednja\s+po\s+vi[dđ]enju/i.test(productName)) {
    return 'savings'
  }
  return 'current'
}

function parseTermDeposit (text: string): ParsedTermDeposit {
  const term = extractField(text, /Period orocenja:\s*(\d+)\s*M\b/)
  const open = extractField(text, new RegExp(`Datum orocenja:\\s*(${DATE})`))
  const maturity = extractField(text, new RegExp(`Datum dospeca:\\s*(${DATE})`))
  const rate = extractField(text, /Primenjena NKS:\s*konformna\s+(\d+(?:\.\d+)?)\s*%/)
  if (term === null || open === null || maturity === null || rate === null) {
    throw new Error('cannot parse Yettel Bank term deposit terms')
  }
  return {
    openDate: parseDmyToIso(open),
    maturityDate: parseDmyToIso(maturity),
    termMonths: Number(term),
    interestRate: Number(rate)
  }
}

function parseHolderName (lines: string[]): string | null {
  const index = lines.findIndex(line => line.startsWith('Ime, ime roditelja i prezime:'))
  const inline = index === -1 ? '' : lines[index].slice('Ime, ime roditelja i prezime:'.length).trim()
  if (inline !== '') {
    return inline
  }
  const next = index === -1 ? undefined : lines[index + 1]
  return next === undefined || next.startsWith('Adresa:') ? null : next
}

interface DocumentHeader {
  holderName: string | null
  balanceDate: string | null
}

function parseAccount (text: string, lines: string[], header: DocumentHeader): ParsedStatementAccount {
  const accountNumber = extractField(text, /Broj računa:\s*(\d+)/)
  const instrument = extractField(text, /Izvod po valuti:\s*([A-Z]{3})/)
  const availableRaw = extractField(text, new RegExp(`Raspoloživa sredstva:\\s*(${AMOUNT})`))
  const balanceDateRaw = extractField(text, new RegExp(`Datum izvoda:\\s*(${DATE})`)) ?? header.balanceDate
  const balance = parseClosingBalance(lines)

  if (accountNumber === null || instrument === null || balanceDateRaw === null || balance === null) {
    throw new Error('cannot parse Yettel Bank statement header')
  }

  const productName = parseProductName(lines)
  const kind = parseKind(productName)
  return {
    accountNumber,
    kind,
    instrument,
    balance,
    // Savings and term deposit sections do not print available funds.
    available: availableRaw === null ? balance : parseSerbianAmount(availableRaw),
    balanceDate: parseDmyToIso(balanceDateRaw),
    productName,
    holderName: parseHolderName(lines) ?? header.holderName,
    termDeposit: kind === 'termDeposit' ? parseTermDeposit(text) : null
  }
}

function parseTransactions (lines: string[]): ParsedStatementTransaction[] {
  const transactions: ParsedStatementTransaction[] = []

  for (let i = 0; i < lines.length; i++) {
    const refMatch = REF_LINE.exec(lines[i])
    if (refMatch === null) {
      continue
    }
    const ref = refMatch[1]
    const rowNumber = String(transactions.length + 1)

    let description: string | null = null
    for (let j = i - 1; j >= 0 && j >= i - 4; j--) {
      const descMatch = DESCRIPTION_LINE.exec(lines[j])
      if (descMatch !== null && descMatch[1] === rowNumber && !AMOUNT_LINE.test(lines[j]) && !PAGE_FOOTER.test(lines[j])) {
        description = descMatch[2].trim()
        break
      }
    }

    let amountMatch: RegExpExecArray | null = null
    for (let j = i + 1; j < lines.length && j <= i + 4; j++) {
      amountMatch = AMOUNT_LINE.exec(lines[j])
      if (amountMatch !== null) {
        break
      }
    }

    if (description === null || amountMatch === null) {
      throw new Error(`cannot parse Yettel Bank statement row ${rowNumber} (Ref. ${ref})`)
    }

    const isplata = parseSerbianAmount(amountMatch[3])
    const uplata = parseSerbianAmount(amountMatch[4])
    const amount = Math.round((uplata - isplata) * 100) / 100
    const hasOriginal = refMatch[2] !== undefined && refMatch[3] !== undefined
    const originalAmount = hasOriginal ? (amount < 0 ? -1 : 1) * Math.abs(parseSerbianAmount(refMatch[2])) : null

    transactions.push({
      id: ref,
      date: parseDmyToIso(amountMatch[2]),
      amount,
      originalAmount,
      originalInstrument: hasOriginal ? refMatch[3] : null,
      description: description.replace(/\s+Kurs:\s*[\d.]+\s*$/, '').trim()
    })
  }

  return transactions
}

export function isYettelStatement (content: string): boolean {
  return content.includes('Yettel Bank ad Beograd') && /\bIZVOD\b/.test(content)
}

// One PDF lists every account of the client: each `Broj računa:` starts a section with its own row numbering.
export function parseStatement (content: string): ParsedStatement[] {
  if (!isYettelStatement(content)) {
    throw new Error('not a Yettel Bank statement')
  }
  const text = unwrapOriginalCurrency(fixEncoding(content))
  const starts = [...text.matchAll(/^[ \t]*Broj računa:/gm)].map(match => match.index as number)
  if (starts.length === 0) {
    throw new Error('cannot parse Yettel Bank statement header')
  }
  const header: DocumentHeader = {
    holderName: parseHolderName(toLines(text.slice(0, starts[0]))),
    balanceDate: extractField(text, new RegExp(`Datum izvoda:\\s*(${DATE})`))
  }
  return starts.map((start, i) => {
    const section = text.slice(start, starts[i + 1] ?? text.length)
    const lines = toLines(section)
    return {
      account: parseAccount(section, lines, header),
      transactions: parseTransactions(lines)
    }
  })
}
