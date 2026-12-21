import get from '../../types/get'
import { decimal, minorUnits } from '../../common/decimal'
import { assertReceipt, localDateTime, optional, text } from '../../common/receiptFetcher/receipt'
import type { Receipt } from '../../types/receiptFetcher'

export function convertReceipt (data: unknown): Receipt {
  const document = get(data, 'crkDocumentContent.dokument')
  const seller = get(document, 'podmiot1')
  const nip = text(get(seller, 'NIP'))
  const address = get(seller, 'adresPod')
  const line = (fields: string[]): string => fields.map(key => text(get(address, key))).filter(Boolean).join(' ')
  const location = [line(['ulica', 'nrDomu', 'nrLok']), line(['kodPoczt', 'miejsc'])].filter(Boolean).join(', ')
  const ticket = get(document, 'paragon')
  const positions = get(ticket, 'pozycja')
  const payments = get(ticket, 'platnosc')
  assert(get(document, 'naglowek.wersja') === 'JPK_KASA_PARAGON_v2-0' && get(ticket, 'podsum.waluta') === 'PLN', 'Unsupported JPK receipt format')
  assert(Array.isArray(positions), 'Missing JPK positions')
  assert(payments == null || Array.isArray(payments), 'Invalid JPK payments')
  const totalAmount = minorUnits(get(ticket, 'podsum.sumaBrutto'))
  assert(totalAmount === decimal(get(data, 'grossSaleValue')), 'Conflicting eparagony totals')
  // CRK reports gross positions in grosze. The tax summary overlaps these contributions.
  const receipt = {
    completeness: 'full',
    currency: 'PLN',
    operation: 'sale',
    issuedAt: localDateTime(get(data, 'createdAtTimeZone')),
    totalAmount,
    merchant: {
      ...optional('name', text(get(data, 'merchantName')) ?? text(get(seller, 'nazwaPod'))),
      ...optional('address', text(location)),
      ...(nip === undefined ? {} : { identifiers: [{ countryCode: 'PL', scheme: 'NIP', value: nip }] })
    },
    items: positions.map((row: unknown) => {
      const item = get(row, 'towar')
      assert(get(item, 'oper') === false, 'Unsupported JPK position')
      return {
        name: text(get(item, 'nazwa')),
        quantity: decimal(get(item, 'ilosc')),
        unitPrice: minorUnits(get(item, 'cena')),
        totalAmount: minorUnits(get(item, 'brutto'))
      }
    }),
    ...(payments == null || payments.some((entry: unknown) => get(entry, 'reszta') !== false || get(entry, 'waluta') !== 'PLN')
      ? {}
      : {
          payments: payments.map((entry: unknown) => ({ method: 'other', amount: minorUnits(get(entry, 'wart')) }))
        })
  }
  assertReceipt(receipt)
  return receipt
}
