import { ParsedStatement, ParsedStatementAccount, ParsedStatementTransaction } from './models'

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

function parseProductName (lines: string[]): string | null {
  const index = lines.findIndex(line => line.startsWith('Datum izvoda:'))
  const candidate = index > 0 ? lines[index - 1] : undefined
  if (candidate === undefined || AMOUNT_LINE.test(candidate) || /^\d/.test(candidate)) {
    return null
  }
  return candidate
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

function parseAccount (text: string, lines: string[]): ParsedStatementAccount {
  const accountNumber = extractField(text, /Broj računa:\s*(\d+)/)
  const instrument = extractField(text, /Izvod po valuti:\s*([A-Z]{3})/)
  const availableRaw = extractField(text, new RegExp(`Raspoloživa sredstva:\\s*(${AMOUNT})`))
  const balanceDateRaw = extractField(text, new RegExp(`Datum izvoda:\\s*(${DATE})`))
  const balance = parseClosingBalance(lines)

  if (accountNumber === null || instrument === null || availableRaw === null || balanceDateRaw === null || balance === null) {
    throw new Error('cannot parse Yettel Bank statement header')
  }

  return {
    accountNumber,
    instrument,
    balance,
    available: parseSerbianAmount(availableRaw),
    balanceDate: parseDmyToIso(balanceDateRaw),
    productName: parseProductName(lines),
    holderName: parseHolderName(lines)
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

export function parseStatement (content: string): ParsedStatement[] {
  if (!isYettelStatement(content)) {
    throw new Error('not a Yettel Bank statement')
  }
  const text = unwrapOriginalCurrency(fixEncoding(content))
  const lines = toLines(text)
  return [{
    account: parseAccount(text, lines),
    transactions: parseTransactions(lines)
  }]
}
