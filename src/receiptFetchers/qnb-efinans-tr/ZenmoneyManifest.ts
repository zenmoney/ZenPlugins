import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'
import { invoiceUrl } from './code'

export const manifest: ReceiptFetcherManifest = {
  id: 'qnb-efinans-tr',
  countryCodes: ['TR'],
  capabilities: { fetchReceipt: { matcher: invoiceUrl } }
}
