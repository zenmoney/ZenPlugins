import type { Receipt, ReceiptItem, ReceiptMerchant, ReceiptDateTime, ReceiptPayment, ReceiptAdjustment } from '../../types/receiptFetcher'
import _ from 'lodash'
import cheerio from 'cheerio'
import { decimal, divideExact, subtract } from '../../common/decimal'
import { assertReceipt, fiscalDate, optional, text } from '../../common/receiptFetcher/receipt'

export function convertReceipt (receiptHtml: unknown, code: string): Receipt {
  assert(typeof receiptHtml === 'string', 'Unexpected receipt payload')
  if (receiptHtml.length === 0) {
    throw new Error('Unexpected receipt payload')
  }

  function parseReceiptFloat (str: string): string {
    return decimal(str.replace(',', '.').replace(/\s/g, ''))
  }
  const $ = cheerio.load(receiptHtml, {
    normalizeWhitespace: true,
    xmlMode: false
  })

  let sum
  const cardSumMatch = receiptHtml.match(/Карта: ([\d\s]*[.,]\d*)/)
  const cardSum = (cardSumMatch != null) && ((cardSumMatch[1]?.length ?? 0) > 0) ? parseReceiptFloat(cardSumMatch[1]) : null
  try {
    const match = code.match(/s=([^&]+)/)
    assert(match !== null, 'Missing code total')
    sum = match[1]
  } catch (e) {
    const total = $.root().text().match(/ИТОГО:?\s*([\d\s.,]+)/)
    sum = (total != null) ? total[1] : null
  }
  const ticket = $('.ready_ticket.tickets_data_for_print')
  assert(ticket.length === 1, 'Expected one receipt')
  const payee = ticket.find('.ticket_header > div:first-child > span').text().trim()
  const binMatch = receiptHtml.match(/(ИИН\/БИН|БИН)\D+(\d+)/)
  const bin = binMatch !== null ? binMatch[2] : ''
  const issuedAt: Partial<ReceiptDateTime> = fiscalDate(code)
  const merchant: ReceiptMerchant = { ...optional('name', text(payee)) }
  const items: ReceiptItem[] = []
  const adjustments: ReceiptAdjustment[] = []
  const totalAmount: string | undefined = (sum != null) ? parseReceiptFloat(sum) : undefined
  let payments: ReceiptPayment[] | undefined
  const itemsHtml = ticket.find('.ticket_body > ol').children()
  _.times(itemsHtml.length, (i) => {
    const details = $(itemsHtml[i]).children('div')
    const label = details.contents().first().text().trim()
    const rounding = label.match(/^(Коррекция округления \(наценка\)|(?:ROUND|Коррекция округления) \(Жеңілдік \/скидка\))\s+([\d\s.]+)$/)
    if (rounding !== null) {
      const amount = parseReceiptFloat(rounding[2])
      adjustments.push({ kind: 'rounding', name: rounding[1], amount: rounding[1].endsWith('(наценка)') ? amount : subtract('0', amount) })
      return
    }
    const taxMatch = details.children('div').text().trim().match(/^(ҚҚС қоса алғанда \/ в т\.ч НДС)\(([\d.]+)%\):\s*([\d\s.]+)$/)
    const tax: ReceiptAdjustment | undefined = taxMatch === null
      ? undefined
      : {
          kind: 'tax', name: taxMatch[1], percent: decimal(taxMatch[2]), amount: parseReceiptFloat(taxMatch[3])
        }
    const discount = label.match(/^(.+?)\s+\((Жеңілдік \/скидка)\)\s+([\d\s.]+)$/)
    if (discount !== null) {
      const matches = items.filter(item => item.name === discount[1])
      assert(matches.length === 1, 'Expected one item for the named receipt discount', { itemIndex: i })
      const item = matches[0]
      const amount = parseReceiptFloat(discount[3])
      item.originalTotalAmount ??= item.totalAmount
      item.originalUnitPrice ??= item.unitPrice
      item.totalAmount = subtract(item.totalAmount, amount)
      delete item.unitPrice
      Object.assign(item, optional('unitPrice', divideExact(item.totalAmount, item.quantity)))
      if (tax !== undefined) {
        const originalTax = item.adjustments?.find(entry => entry.kind === 'tax' && entry.percent === tax.percent)
        assert(originalTax !== undefined, 'Missing item VAT for the discount')
        originalTax.amount = subtract(originalTax.amount, tax.amount)
      }
      item.adjustments ??= []
      item.adjustments.push({ kind: 'discount', name: discount[2], amount: subtract('0', amount) })
      return
    }
    const name = $(itemsHtml[i]).children().first().text().trim()
    const infoNode = $(itemsHtml[i]).children('div').children('b')[0]?.next
    const info = infoNode != null
      ? $(infoNode).text().trim()
      : ''
    const infoMatch = info.match(/^([\s\d.]+)\s*x\s*([\d.]+)\s*([^=]*)=\s*([\s\d.]+)/)
    assert(infoMatch !== null, 'Invalid receipt item amounts', { itemIndex: i })
    const unit = infoMatch[3].trim()
    items.push({
      name,
      totalAmount: parseReceiptFloat(infoMatch[4]),
      unitPrice: parseReceiptFloat(infoMatch[1]),
      quantity: parseReceiptFloat(infoMatch[2]),
      ...(['шт', 'кг'].includes(unit) ? { unit } : {}),
      ...(tax === undefined ? {} : { adjustments: [tax] })
    })
  })
  if (cardSum != null) payments = [{ method: 'card', amount: cardSum }]
  if ((bin.length > 0)) {
    merchant.identifiers = [{ value: bin, countryCode: 'KZ', scheme: binMatch?.[1] === 'БИН' ? 'BIN' : 'IIN/BIN' }]
  }
  const receipt = {
    completeness: 'full',
    currency: 'KZT',
    operation: 'unknown',
    issuedAt,
    items,
    totalAmount,
    ...(Object.keys(merchant).length > 0 ? { merchant } : {}),
    ...(payments !== undefined ? { payments } : {}),
    ...(adjustments.length > 0 ? { adjustments } : {})
  }
  assertReceipt(receipt)
  return receipt
}
