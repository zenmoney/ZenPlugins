import get from '../../types/get'
import { decimal, divideExact } from '../../common/decimal'
import { assertReceipt, localDateTime, optional, text } from '../../common/receiptFetcher/receipt'
import type { Receipt } from '../../types/receiptFetcher'

export function convertReceipt (data: unknown, created: string): Receipt {
  const stamp = get(data, 'dateTimeCreated')
  assert(typeof stamp === 'string' && Date.parse(stamp.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) === Date.parse(created), 'Tatime invoice time mismatch')
  // Fiscalization Service Technical Specification v06, p. 34. Currency is supplied for non-ALL settlement.
  assert(get(data, 'currency') === null, 'Unverified foreign currency settlement')
  const items = get(data, 'items')
  const payments = get(data, 'paymentMethod')
  assert(Array.isArray(items) && Array.isArray(payments), 'Missing Tatime invoice details')
  const id = text(get(data, 'seller.idNum'))
  const address = [text(get(data, 'seller.town')), text(get(data, 'seller.address'))].filter(Boolean).join(', ')
  const receipt = {
    completeness: 'full',
    ...optional('id', text(get(data, 'fic'))),
    operation: 'unknown',
    currency: 'ALL',
    issuedAt: localDateTime(created),
    totalAmount: decimal(get(data, 'totalPrice')),
    merchant: {
      ...optional('name', text(get(data, 'seller.name'))),
      ...optional('address', text(address)),
      ...(id !== undefined && get(data, 'seller.idType') === 'NUIS' ? { identifiers: [{ countryCode: 'AL', scheme: 'NUIS', value: id }] } : {})
    },
    items: items.map((item: unknown) => {
      const quantity = decimal(get(item, 'quantity'))
      const totalAmount = decimal(get(item, 'priceAfterVat'))
      const tax = get(item, 'vatAmount')
      const price = get(item, 'unitPriceAfterVat')
      return {
        name: text(get(item, 'name')),
        quantity,
        ...optional('unit', text(get(item, 'unit'))),
        ...optional('unitPrice', get(item, 'rebate') === 0 && price != null ? decimal(price) : divideExact(totalAmount, quantity)),
        totalAmount,
        ...(tax == null
          ? {}
          : {
              adjustments: [{
                kind: 'tax',
                amount: decimal(tax),
                ...(get(item, 'vatRate') == null ? {} : { percent: decimal(get(item, 'vatRate')) }),
                ...(get(item, 'priceBeforeVat') == null ? {} : { baseAmount: decimal(get(item, 'priceBeforeVat')) })
              }]
            })
      }
    }),
    payments: payments.map((payment: unknown) => {
      const code = get(payment, 'typeCode')
      const amount = decimal(get(payment, 'amount'))
      if (code === 'BANKNOTE') return { method: 'cash', amount }
      if (code === 'CARD') return { method: 'card', amount }
      return { method: 'other', amount, ...optional('name', text(get(payment, 'type'))) }
    })
  }
  assertReceipt(receipt)
  return receipt
}
