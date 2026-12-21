import { queryParams } from '../../common/receiptFetcher/receipt'
import get from '../../types/get'
import { verifyInvoice } from './fetchApi'
import { receiptUrl } from './code'

export async function fetchReceipt (code: string): Promise<{ status: 'found', data: unknown, created: string } | { status: 'notApplicable' | 'notFound' }> {
  if (!receiptUrl.test(code)) return { status: 'notApplicable' }
  const { iic, tin, crtd } = queryParams(code.replace(/\+/g, '%2B'))
  if (typeof iic !== 'string' || !/^[0-9a-f]{32}$/i.test(iic) || typeof tin !== 'string' || !/^[A-Z]\d{8}[A-Z]$/.test(tin) ||
    typeof crtd !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(crtd) || isNaN(Date.parse(crtd))) return { status: 'notApplicable' }
  const data = await verifyInvoice({ iic, tin, dateTimeCreated: crtd })
  // InvoiceCheck main.4fb42b61a63bdd72ffc1.js treats JSON null as an absent invoice.
  if (data === null) return { status: 'notFound' }
  assert(get(data, 'iic') === iic && get(data, 'issuerTaxNumber') === tin, 'Tatime invoice identity mismatch')
  return { status: 'found', data, created: crtd }
}
