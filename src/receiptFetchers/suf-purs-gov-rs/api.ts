import { hasHost } from '../../common/receiptFetcher/receipt'
import { emptyItemTable } from './converters'
import { fetchReceipt as fetchReceiptRaw, fetchSpecifications, resolveShortLink } from './fetchApi'

export async function fetchReceipt (code: string): Promise<{ status: 'found', data: string, specifications?: unknown } | { status: 'notApplicable' | 'notFound' | 'pending' }> {
  if (/^https:\/\/128\.pl\/[A-Za-z0-9]+$/.test(code)) {
    const target = await resolveShortLink(code)
    // A general shortener is not a provider. Never follow an unrelated destination.
    if (!/^https:\/\/suf\.purs\.gov\.rs\/v\/\?vl=[^\s#]+$/.test(target)) return { status: 'notApplicable' }
    code = target
  }
  if (!hasHost(code, ['suf.purs.gov.rs'])) return { status: 'notApplicable' }
  const data = await fetchReceiptRaw(code)
  assert(data.length > 0, 'Empty receipt page')
  if (!emptyItemTable.test(data)) return { status: 'found', data }
  const invoice = data.match(/viewModel\.InvoiceNumber\('([^']+)'\)/)?.[1]
  const token = data.match(/viewModel\.Token\('([^']+)'\)/)?.[1]
  assert(invoice !== undefined && token !== undefined, 'Missing invoice specification lookup')
  return { status: 'found', data, specifications: await fetchSpecifications(invoice, token) }
}
