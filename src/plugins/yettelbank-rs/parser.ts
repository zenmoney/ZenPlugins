import { ParsedStatement, ParsedStatementAccount, ParsedStatementTransaction } from './models'

// The transaction description font ships a broken ToUnicode map for "Č":
// pdf.js decodes it as "ÄŚ". Every other diacritic decodes correctly.
function fixEncoding (text: string): string {
  return text.replace(/ÄŚ/g, 'Č')
}

function parseSerbianAmount (raw: string): number {
  const normalized = raw.replace(/\./g, '').replace(',', '.')
  const value = Number(normalized)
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

const AMOUNT_LINE = /^(\d{2}\.\d{2}\.\d{4})\s+(\d{2}\.\d{2}\.\d{4})\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)$/
const DESCRIPTION_LINE = /^(\d+)\s+(.+?)$/
const REF_LINE = /^Ref\. \[(\d+)\](?:\s+Originalni iznos\s*:\s*([\d.,]+)\s+Originalna valuta\s*:\s*([A-Z]{3}))?/

function extractField (text: string, label: RegExp): string | null {
  return label.exec(text)?.[1]?.trim() ?? null
}

function parseAccount (text: string): ParsedStatementAccount {
  const accountNumber = extractField(text, /Broj računa:\s*(\d+)/)
  const instrument = extractField(text, /Izvod po valuti:\s*([A-Z]{3})/)
  const balanceRaw = extractField(text, /Raspoloživa sredstva:\s*([\d.,]+)/)
  const balanceDateRaw = extractField(text, /Datum izvoda:\s*(\d{2}\.\d{2}\.\d{4})/)
  const productName = extractField(text, /\n\s*(Multivalutni račun[^\n]*?)\s*\n/)

  if (accountNumber === null || instrument === null || balanceRaw === null || balanceDateRaw === null) {
    throw new Error('не удалось разобрать заголовок выписки Yettel Bank')
  }

  return {
    accountNumber,
    instrument,
    balance: parseSerbianAmount(balanceRaw),
    balanceDate: parseDmyToIso(balanceDateRaw),
    productName: productName === null ? null : productName.trim()
  }
}

function parseTransactions (text: string): ParsedStatementTransaction[] {
  const lines = text.split('\n').map(line => line.trim()).filter(line => line !== '')
  const transactions: ParsedStatementTransaction[] = []

  for (let i = 0; i < lines.length; i++) {
    const refMatch = REF_LINE.exec(lines[i])
    if (refMatch === null) {
      continue
    }

    // Description: the nearest preceding numbered row line
    let description: string | null = null
    for (let j = i - 1; j >= 0 && j >= i - 4; j--) {
      const descMatch = DESCRIPTION_LINE.exec(lines[j])
      if (descMatch !== null && !AMOUNT_LINE.test(lines[j])) {
        description = descMatch[2].trim()
        break
      }
    }

    // Amounts: the nearest following date/date/amount/amount/amount line
    let amountMatch: RegExpExecArray | null = null
    for (let j = i + 1; j < lines.length && j <= i + 4; j++) {
      amountMatch = AMOUNT_LINE.exec(lines[j])
      if (amountMatch !== null) {
        break
      }
    }

    if (description === null || amountMatch === null) {
      throw new Error(`не удалось разобрать операцию выписки Yettel Bank (Ref. ${refMatch[1]})`)
    }

    const isplata = parseSerbianAmount(amountMatch[3])
    const uplata = parseSerbianAmount(amountMatch[4])
    const amount = uplata - isplata
    const hasOriginal = refMatch[2] !== undefined && refMatch[3] !== undefined
    const originalAmount = hasOriginal ? Math.sign(amount) * parseSerbianAmount(refMatch[2]) : null

    transactions.push({
      id: refMatch[1],
      date: parseDmyToIso(amountMatch[2]),
      amount,
      originalAmount,
      originalInstrument: hasOriginal ? refMatch[3] : null,
      // Drop the trailing " Kurs: <rate>" marker; the original amount is kept separately
      description: description.replace(/\s+Kurs:\s*[\d.]+\s*$/, '').trim()
    })
  }

  return transactions
}

export function parseStatement (content: string): ParsedStatement[] {
  const text = fixEncoding(content)
  if (!text.includes('Yettel Bank ad Beograd') || !/\bIZVOD\b/.test(text)) {
    throw new Error('похоже, это не выписка Yettel Bank')
  }
  return [{
    account: parseAccount(text),
    transactions: parseTransactions(text)
  }]
}
