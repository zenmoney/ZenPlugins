import bigInt from 'big-integer'
import type { Receipt, ReceiptItem } from '../../types/receiptFetcher'
import { decimal, divideExact, minorUnits } from '../../common/decimal'
import { assertReceipt } from '../../common/receiptFetcher/receipt'

const localizedAmount = '[0-9]+(?:[ \\u00a0][0-9]{3})*,[0-9]{2}'
const localizedItem = new RegExp(`^(\\d+,\\d+) x (${localizedAmount})\\s+(${localizedAmount})$`)
const localizedTotal = new RegExp(`^ИТОГО К ОПЛАТЕ:\\s+(${localizedAmount})$`)
const localizedCardPayment = new RegExp(`^БП Карта:\\s+(${localizedAmount})$`)
const parseAmount = (value: string): string => decimal(value.replace(/[ \u00a0]/g, '').replace(',', '.'))

export function convertReceipt (source: unknown): Receipt {
  assert(typeof source === 'string', 'Expected Webkassa PDF text')
  const lines = source.split('\n').map(line => line.trim()).filter(line => line !== '' && line !== '____')
  const header = lines.findIndex(line => /^(?:N|No) док\. \d+$/.test(line))
  const unpIndex = lines.findIndex(line => /^УНП\s+\d{9}$/.test(line))
  const unp = lines[unpIndex]?.match(/\d{9}/)?.[0]
  const uid = lines.find(line => /^УИ:?\s+[A-Fa-f0-9]{24}$/.test(line))?.slice(-24)

  const localized = unpIndex >= 3 && header > unpIndex &&
    /^РН СККО\s+\d+$/.test(lines[unpIndex + 1]) && lines[header - 1] === 'Платежный документ'
  const totalPattern = localized ? localizedTotal : /^ИТОГО К ОПЛАТЕ\s+([\d.]+)$/
  const totalIndex = lines.findIndex(line => totalPattern.test(line))
  assert(header > 0 && totalIndex > header && unp !== undefined && uid !== undefined, 'Incomplete Webkassa receipt')
  // The localized SKKO retail form prints local-currency prices without a suffix
  // (Belarus retail rules, Resolution No. 703, para. 19). Amount patterns for this
  // form are limited to unsuffixed amounts; the legacy form still requires BYN.
  assert(localized || source.includes('BYN'), 'Missing Webkassa receipt currency')

  const timestamp = localized
    ? source.match(/(?:^|\n)Дата и время:\s+(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}:\d{2}:\d{2})/)
    : source.match(/(?:^|\n)(\d{2})\.(\d{2})\.(\d{2})\s+(\d{2}:\d{2}:\d{2})/)
  assert(timestamp !== null, 'Missing Webkassa receipt timestamp')
  const year = localized
    ? timestamp[3]
    : source.match(new RegExp(`${timestamp[1]}\\.${timestamp[2]}\\.(\\d{2}${timestamp[3]})\\s+\\d{2}:\\d{2}:\\d{2}`))?.[1]
  assert(year !== undefined, 'Missing unambiguous Webkassa calendar year')

  const itemPattern = localized ? localizedItem : /^([\d.]+) \* ([\d.]+)(?: - скидка ([\d.]+))?\s+([\d.]+)$/
  const items: ReceiptItem[] = []
  let name: string[] = []
  for (let i = header + 1; i < totalIndex; i++) {
    const line = lines[i]
    if (/^-+$/.test(line)) continue
    // The final VAT breakdown repeats the tax included in the item prices.
    if (!localized && /^ИТОГО НДС\s+\d+\.\d{2}$/.test(line)) {
      const breakdown = lines.slice(i + 1, totalIndex)
      assert(breakdown.length > 0 && breakdown.every(row => /^НДС \d+%\s+\d+\.\d{2}$/.test(row)) &&
        items.every(item => item.adjustments?.some(entry => entry.kind === 'tax')), 'Unexpected Webkassa VAT summary')
      break
    }
    const quote = line.match(itemPattern)
    if (quote !== null) {
      assert(name.length > 0, 'Missing Webkassa item name')
      const title = name.join(' ')
      const unit = title.match(/, (шт|УП)$/)
      const quantity = parseAmount(quote[1])
      const totalAmount = parseAmount(quote[localized ? 3 : 4])
      const item: ReceiptItem = { name: unit === null ? title : title.slice(0, -unit[0].length), quantity, totalAmount }
      if (unit !== null) item.unit = unit[1]
      if (!localized && quote[3] !== undefined) {
        item.originalUnitPrice = parseAmount(quote[2])
        item.adjustments = [{ kind: 'discount', name: 'скидка', amount: decimal('-' + quote[3]) }]
        const price = divideExact(totalAmount, quantity)
        if (price !== undefined) item.unitPrice = price
      } else {
        item.unitPrice = parseAmount(quote[2])
      }
      if (!localized && lines[i + 1] === 'в том числе НДС за 1 единицу') {
        const vat = lines[i + 2]?.match(/^НДС (\d+)%\s+(\d+)\.(\d{2})$/)
        assert(vat != null && /^\d+$/.test(quantity), 'Unsupported Webkassa VAT per unit')
        const amount = minorUnits(bigInt(vat[2] + vat[3]).multiply(quantity).toString())
        item.adjustments = [...(item.adjustments ?? []), { kind: 'tax', name: 'НДС', percent: decimal(vat[1]), amount }]
        i += 2
      }
      items.push(item)
      name = []
    } else {
      assert(!/^(?:Скидка|Наценка|НДС|в том числе НДС|ИТОГО НДС)|^[\d.,]+\s*[*×x]/i.test(line), 'Unsupported Webkassa item row')
      name.push(line)
    }
  }
  assert(name.length === 0, 'Incomplete Webkassa item')
  const total = lines[totalIndex].match(totalPattern)?.[1]
  assert(total !== undefined, 'Missing Webkassa receipt total')
  const cardPattern = localized ? localizedCardPayment : /^Банковская карта\s+([\d.]+)$/
  const payments = lines.slice(totalIndex + 1)
    .map(line => line.match(cardPattern))
    .flatMap(match => match === null ? [] : [{ method: 'card' as const, amount: parseAmount(match[1]) }])
  const receipt: Receipt = {
    completeness: 'full',
    currency: 'BYN',
    operation: source.includes('ОПЛАТА') ? 'sale' : 'unknown',
    id: uid,
    issuedAt: { date: `${year}-${timestamp[2]}-${timestamp[1]}`, time: timestamp[4] },
    totalAmount: parseAmount(total),
    merchant: {
      name: lines[0],
      address: localized ? lines.slice(2, unpIndex).join(', ') : lines[1],
      identifiers: [{ value: unp, countryCode: 'BY', scheme: 'UNP' }]
    },
    items,
    payments
  }
  // Bonus accrual/balance and the repeated terminal slip are not extra settlement contributions.
  assertReceipt(receipt)
  return receipt
}
