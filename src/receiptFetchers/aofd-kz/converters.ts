import { load } from 'cheerio'
import { decimal } from '../../common/decimal'
import { assertReceipt, fiscalDate, localDateTime, optional, queryParams, text } from '../../common/receiptFetcher/receipt'
import type { Receipt } from '../../types/receiptFetcher'

const money = (value: string): string => decimal(value.replace(/\s/g, '').replace(',', '.'))

export function convertReceipt (html: string, code: string): Receipt {
  const $ = load(html)
  const ticket = $('.ready_ticket.tickets_data_for_print')
  assert(ticket.length === 1, 'Expected one AOFD receipt')
  const { i, f, s } = queryParams(code)
  assert(ticket.find('#ticket_fiscal_mark').text().trim() === i && ticket.find('#ticket_state_number').text().trim() === f, 'AOFD fiscal reference mismatch')
  const header = ticket.find('.ticket_header > div').toArray().map(node => $(node).text().replace(/\s+/g, ' ').trim())
  const id = header.join('\n').match(/^ИИН\/БИН:\s*(\d+)$/m)
  const address = header.find(line => line.startsWith('Адрес:'))?.slice(6).trim()
  const issuedAt = fiscalDate(code)
  const stamp = localDateTime(ticket.attr('data-ticket-date')?.replace(' ', 'T').replace(/\.0+$/, ''))
  assert(stamp.date === issuedAt.date && stamp.time === issuedAt.time, 'AOFD fiscal time mismatch')
  const totalAmount = money(ticket.find('#ticket_total').text())
  assert(totalAmount === decimal(s), 'AOFD total mismatch')
  const payments = ticket.find('.total_sum li').toArray().map(node => {
    const payment = $(node).text().trim().match(/^([^:]+):\s*([\d\s.,]+)$/)
    assert(payment !== null, 'Unexpected AOFD payment')
    const amount = money(payment[2])
    if (payment[1] === 'Карта') return { method: 'card', amount }
    if (payment[1] === 'Наличные') return { method: 'cash', amount }
    return { method: 'other', name: payment[1], amount }
  })
  const receipt = {
    completeness: 'full',
    currency: 'KZT',
    operation: header.includes('Кассовый чек / Продажа') ? 'sale' : 'unknown',
    issuedAt,
    totalAmount,
    merchant: {
      name: text(header[0]),
      ...optional('address', text(address)),
      ...(id === null ? {} : { identifiers: [{ countryCode: 'KZ', scheme: 'IIN/BIN', value: id[1] }] })
    },
    ...(payments.length === 0 ? {} : { payments }),
    items: ticket.find('.ticket_body > ol').children().toArray().map((row, index) => {
      const details = $(row).children('.ready_ticket__item')
      const quote = details.clone().children().remove().end().text().trim().match(/^([\d\s.,]+)\s*x\s*([\d.,]+)\s*(.*?)\s*=\s*([\d\s.,]+)$/s)
      assert(details.length === 1 && quote !== null, 'Invalid AOFD item', { index })
      const adjustments = details.children('div').text().trim().split(/\n+/).filter(Boolean).map(line => {
        const tax = line.trim().match(/^-налог \(([\d.,]+)%\):\s*([\d\s.,]+)$/)
        assert(tax !== null, 'Unsupported AOFD item adjustment', { index })
        return { kind: 'tax', amount: money(tax[2]), percent: money(tax[1]) }
      })
      return {
        name: text($(row).children('.wb-all').text()),
        unitPrice: money(quote[1]),
        quantity: money(quote[2]),
        ...optional('unit', text(quote[3])),
        totalAmount: money(quote[4]),
        ...(adjustments.length === 0 ? {} : { adjustments })
      }
    })
  }
  assertReceipt(receipt)
  return receipt
}
