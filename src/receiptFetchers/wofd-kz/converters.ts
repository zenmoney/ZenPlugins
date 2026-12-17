import get from '../../types/get'
import type { Receipt, ReceiptAdjustment, ReceiptItem, ReceiptPayment } from '../../types/receiptFetcher'
import { add, decimal, divideExact, subtract } from '../../common/decimal'
import { assertReceipt, optional } from '../../common/receiptFetcher/receipt'

const number = (value: string): string => decimal(value.replace(/[\s₸]/g, '').replace(',', '.'))
const vatLine = /^ҚҚС\/НДС\s+([\d\s,]+)₸$/

function itemName (lines: string[]): string {
  // Numbered barcode labels wrap at 46 characters, including in the middle of a word.
  const prefix = /^\d+\. \d{13}: /
  if (prefix.test(lines[0])) return lines.join('').replace(prefix, '')
  return lines.join(' ').replace(/\s*\(КОД:\d+\)$/, '').trim()
}

export function convertReceipt (source: unknown): Receipt {
  assert(get(source, 'found') === 1, 'Missing WOFD receipt')
  const rows = get(source, 'ticket')
  assert(Array.isArray(rows), 'Missing WOFD print rows')
  const lines = rows.map((row: unknown) => { const value = get(row, 'text'); assert(typeof value === 'string', 'Invalid WOFD print row'); return value.trim() })
  const start = lines.findIndex(line => /^\*+$/.test(line))
  const end = lines.findIndex((line, i) => i > start && /^-+$/.test(line))
  const tinIndex = lines.findIndex(line => /^БСН\/БИН \d+$/.test(line))
  const date = lines.join('\n').match(/УАҚЫТЫ\/ВРЕМЯ: (\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2}:\d{2})/)
  const total = lines.slice(end + 1).join('\n').match(/^БАРЛЫҒЫ\/ИТОГО:[ \t]*\n?([^\n]+₸)$/m)
  assert(start > 0 && end > start && tinIndex > 0 && date !== null && total !== null, 'Incomplete WOFD receipt')
  // A trailing basket adjustment may print its included VAT. Consume it only with
  // the matching pair, leaving the last product's VAT and rounding in the item block.
  const adjustments: ReceiptAdjustment[] = []
  let itemsEnd = end
  while (itemsEnd > start + 2) {
    const amountIndex = itemsEnd - (vatLine.test(lines[itemsEnd - 1]) ? 2 : 1)
    const row = lines[amountIndex].match(/^(Наценка|Скидка)\s+([\d\s,]+)₸$/)
    if (row === null) break
    const discount = row[1] === 'Скидка'
    assert(lines[amountIndex - 1] === (discount ? 'ЖЕҢІЛДІК/СКИДКА' : 'ҮСТЕМЕ БАҒА/НАЦЕНКА'), 'Unexpected WOFD basket adjustment')
    const amount = number(row[2])
    adjustments.unshift({ kind: discount ? 'discount' : 'surcharge', name: row[1], amount: discount ? subtract('0', amount) : amount })
    itemsEnd = amountIndex - 1
  }
  const items: ReceiptItem[] = []
  let names: string[] = []
  let item: ReceiptItem | undefined
  let roundingSign: string | undefined
  let taxSign: string | undefined
  for (let i = start + 1; i < itemsEnd; i++) {
    const line = lines[i]
    if (line === '' || line.startsWith('NTIN:') || /^GTIN:\s+\d+$/.test(line)) continue
    // A serialized marking code repeats the following GTIN between identifiers 01 and 21.
    const marking = line.match(/^01(\d{14})21[A-Za-z0-9]+$/)
    if (item !== undefined && names.length === 0 && marking !== null && lines[i + 1] === 'GTIN: ' + marking[1]) continue
    const quote = line.match(/^([\d,]+) \((.+?)\) x ([\d\s,]+)₸\s*= ([\d\s,]+)₸$/)
    if (quote !== null) {
      assert(names.length > 0 && roundingSign === undefined && taxSign === undefined, 'Missing WOFD item name')
      item = { name: itemName(names), quantity: number(quote[1]), unit: quote[2], unitPrice: number(quote[3]), totalAmount: number(quote[4]), adjustments: [] }
      items.push(item); names = []; taxSign = undefined
      continue
    }
    if (line === 'ҮСТЕМЕ БАҒА/НАЦЕНКА' || line === 'ЖЕҢІЛДІК/СКИДКА') {
      assert(item !== undefined && names.length === 0 && roundingSign === undefined, 'Unexpected WOFD adjustment')
      roundingSign = line === 'ҮСТЕМЕ БАҒА/НАЦЕНКА' ? '+' : '-'
      continue
    }
    const rounding = line.match(/^Коррекция округления\s+([\d\s,]+)₸$/)
    if (rounding !== null) {
      assert(item !== undefined && roundingSign !== undefined && item.originalTotalAmount === undefined, 'Missing WOFD adjustment direction')
      const amount = roundingSign === '-' ? subtract('0', number(rounding[1])) : number(rounding[1])
      item.originalUnitPrice = item.unitPrice
      item.originalTotalAmount = item.totalAmount
      item.totalAmount = add(item.totalAmount, amount)
      delete item.unitPrice
      Object.assign(item, optional('unitPrice', divideExact(item.totalAmount, item.quantity)))
      item.adjustments?.push({ kind: 'rounding', name: 'Коррекция округления', amount })
      taxSign = roundingSign; roundingSign = undefined
      continue
    }
    const tax = line.match(vatLine)
    if (tax !== null) {
      assert(item !== undefined && names.length === 0, 'Unexpected WOFD tax')
      const adjustment = item.adjustments?.find(value => value.kind === 'tax')
      const amount = number(tax[1])
      if (taxSign !== undefined) {
        assert(adjustment !== undefined, 'Missing WOFD original tax')
        adjustment.amount = taxSign === '-' ? subtract(adjustment.amount, amount) : add(adjustment.amount, amount)
        taxSign = undefined
      } else {
        assert(adjustment === undefined, 'Duplicate WOFD item tax')
        item.adjustments?.push({ kind: 'tax', name: 'ҚҚС/НДС', amount })
      }
      continue
    }
    assert(roundingSign === undefined && !/^[\d.,]+.*[x×=₸]/.test(line), 'Unsupported WOFD price or adjustment line')
    names.push(line)
  }
  assert(names.length === 0 && roundingSign === undefined && taxSign === undefined, 'Incomplete WOFD item')
  const addressStart = lines.findIndex((line, i) => i > end && /^(?:г\.|район )/.test(line))
  const addressEnd = lines.findIndex((line, i) => i > addressStart && line.startsWith('ФДО:'))
  // Some tickets print the same complete address twice before the OFD details.
  const address = addressStart < 0 || addressEnd < 0 ? undefined : lines.slice(addressStart, addressEnd).join(' ').replace(/^(.+) \1$/, '$1')
  const payments: ReceiptPayment[] = []
  for (const line of lines.slice(end)) {
    if (line.startsWith('Банк картасы/Банковская карта:')) payments.push({ method: 'card', amount: number(line.split(':')[1]) })
    if (line.startsWith('Мобильді/Мобильный:')) payments.push({ method: 'cashless', name: 'Мобильді/Мобильный', amount: number(line.split(':')[1]) })
  }
  const receipt: Receipt = {
    completeness: 'full',
    currency: 'KZT',
    operation: lines.includes('Сату/Продажа') ? 'sale' : 'unknown',
    issuedAt: { date: `${date[3]}-${date[2]}-${date[1]}`, time: date[4] },
    totalAmount: number(total[1]),
    merchant: { name: lines.slice(0, tinIndex).join(' '), identifiers: [{ value: lines[tinIndex].replace('БСН/БИН ', ''), countryCode: 'KZ', scheme: 'BIN' }], ...optional('address', address) },
    items,
    ...optional('adjustments', adjustments.length > 0 ? adjustments : undefined),
    payments
  }
  assertReceipt(receipt)
  return receipt
}
