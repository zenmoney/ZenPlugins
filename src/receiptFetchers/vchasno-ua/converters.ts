import { load } from 'cheerio'
import type { Receipt, ReceiptItem, ReceiptPayment } from '../../types/receiptFetcher'
import { add, decimal, divideExact } from '../../common/decimal'
import { assertReceipt, optional } from '../../common/receiptFetcher/receipt'

interface ItemRow {
  label: string
  product: boolean
  amount: string
}

type ReceiptDetails = Pick<Receipt, 'items' | 'totalAmount' | 'merchant' | 'payments'>

function convertItems (rows: ItemRow[]): ReceiptItem[] {
  const items: ReceiptItem[] = []
  let item: ReceiptItem | undefined
  for (const { label, product, amount } of rows) {
    const quote = label.match(/^(\d+(?:\.\d+)?) x (\d+(?:\.\d+)?)$/)
    if (quote !== null) {
      if (item !== undefined) items.push(item)
      item = { name: '', quantity: decimal(quote[1]), unitPrice: decimal(quote[2]), totalAmount: '' }
    } else if (product) {
      assert(item !== undefined && item.name === '', 'Unexpected receipt product row')
      item.name = label
      item.totalAmount = decimal(amount)
    } else if (label === 'Знижка') {
      assert(item !== undefined && item.totalAmount !== '' && item.originalTotalAmount === undefined, 'Unexpected receipt discount')
      const discount = amount.match(/^(-\d+(?:\.\d+)?)(?:\s|$)/)
      assert(discount !== null, 'Invalid receipt discount')
      item.originalTotalAmount = item.totalAmount
      item.originalUnitPrice = item.unitPrice
      item.totalAmount = add(item.totalAmount, discount[1])
      delete item.unitPrice
      Object.assign(item, optional('unitPrice', divideExact(item.totalAmount, item.quantity)))
      item.adjustments = [{ kind: 'discount', amount: decimal(discount[1]), name: label }]
    } else {
      assert(label === '' || label === 'УКТЗЕД', 'Unsupported receipt item row')
    }
  }
  if (item !== undefined) items.push(item)
  return items
}

function tableDetails ($: ReturnType<typeof load>): ReceiptDetails {
  const check = $('.check')
  const rows = check.children('table').first().find('tr').toArray().map(row => {
    const cells = $(row).children('td')
    const product = cells.eq(0).find('b').length > 0
    return {
      label: (product ? cells.eq(0).find('b') : cells.eq(0)).text().trim(),
      product,
      amount: (product ? cells.eq(2).find('b') : cells.eq(2)).text().trim()
    }
  })
  const tin = check.find('.header').text().match(/ПН\s+(\d+)/)?.[1]
  const amount = (value: string): string => {
    const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s+грн\.$/)
    assert(match !== null, 'Invalid receipt currency or amount')
    return decimal(match[1])
  }
  return {
    totalAmount: amount(check.find('table.sum td').last().text()),
    merchant: { name: check.find('.header h4').text().trim(), address: check.find('.header p').eq(1).text().trim(), ...(tin === undefined ? {} : { identifiers: [{ value: tin, countryCode: 'UA', scheme: 'PN' }] }) },
    items: convertItems(rows),
    payments: check.children('table').eq(1).find('tr').toArray().filter(row => /^(?:Картка|Готівка)$/.test($(row).children('td').first().text().trim())).map(row => ({
      method: $(row).children('td').first().text().trim() === 'Картка' ? 'card' : 'cash', amount: amount($(row).children('td').last().text())
    }))
  }
}

function printedDetails ($: ReturnType<typeof load>): ReceiptDetails {
  const print = $('.check > .pf-check')
  const dividers = print.children('.pf-fill-2d')
  assert(print.length === 1 && dividers.length >= 4, 'Incomplete printed receipt')
  const header = print.children().slice(0, dividers.first().index())
  const name = header.eq(1).text().trim()
  const address = header.eq(2).text().trim()
  const identifier = header.eq(3).text().trim().match(/^(ІД|ПН) (\d+)$/)
  assert(header.length === 4 && name !== '' && address !== '' && identifier !== null, 'Unexpected printed receipt header')

  const rows = dividers.eq(0).nextUntil('.pf-fill-2d').not('.pf-fill-20').toArray().map(row => {
    const cells = $(row).children()
    const label = cells.first().text().trim()
    const product = cells.first().hasClass('pf-hs-fb')
    assert($(row).hasClass('pf-pc') && label !== '', 'Unexpected printed receipt item row')
    return { label, product, amount: cells.filter('.pf-wd-10').text().trim() }
  })

  const section = (index: number): string[][] => dividers.eq(index).nextUntil('.pf-fill-2d').toArray().map(row =>
    $(row).children().toArray().map(cell => $(cell).text().trim()))
  const settlement = section(1)
  const payments: ReceiptPayment[] = []
  for (const [index, [label, value, currency]] of settlement.entries()) {
    if (label === 'Вид операції') continue
    if (label === 'Засіб оплати' && settlement[index - 1]?.[0] === 'Безготівкова') continue
    assert(currency === 'грн' && (label === 'Готівка' || label === 'Безготівкова'), 'Unexpected printed receipt payment')
    const means = settlement[index + 1]
    const byCard = means?.[0] === 'Засіб оплати' && means[1] === 'Картка'
    payments.push({ method: label === 'Готівка' ? 'cash' : byCard ? 'card' : 'cashless', amount: decimal(value) })
  }
  // Applied cash is printed above the total. Tendered cash and change are informational.
  const due = section(2).filter(([label]) => label === 'До сплати')
  assert(due.length === 1 && due[0][2] === 'грн', 'Missing printed receipt total or currency')
  return {
    totalAmount: decimal(due[0][1]),
    merchant: { name, address, identifiers: [{ value: identifier[2], countryCode: 'UA', scheme: identifier[1] === 'ПН' ? 'PN' : 'ID' }] },
    items: convertItems(rows),
    payments
  }
}

export function convertReceipt (source: unknown): Receipt {
  assert(typeof source === 'string', 'Expected Vchasno receipt HTML')
  const $ = load(source)
  const check = $('.check')
  assert(check.length === 1 && check.text().includes('ФІСКАЛЬНИЙ'), 'Missing fiscal receipt')
  const content = check.text().replace(/\s+/g, ' ')
  const date = content.match(/(\d{2})\.(\d{2})\.(\d{4}) (\d{2})-(\d{2})-(\d{2})/)
  const id = content.match(/ЧЕК № ([A-Za-z0-9_-]+)/)?.[1]
  assert(date !== null && id !== undefined, 'Missing receipt identity or timestamp')
  const receipt: Receipt = {
    completeness: 'full',
    currency: 'UAH',
    operation: content.includes('Вид операції Оплата') ? 'sale' : 'unknown',
    id,
    issuedAt: { date: `${date[3]}-${date[2]}-${date[1]}`, time: `${date[4]}:${date[5]}:${date[6]}` },
    ...(check.children('.pf-check').length > 0 ? printedDetails($) : tableDetails($))
  }
  // Printed VAT is a summary of item-inclusive tax; no duplicate root adjustment.
  assertReceipt(receipt)
  return receipt
}
