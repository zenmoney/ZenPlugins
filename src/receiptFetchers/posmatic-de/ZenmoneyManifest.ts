import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'
import { receiptLink } from './code'

export const manifest: ReceiptFetcherManifest = {
  id: 'posmatic-de',
  countryCodes: ['DE'],
  capabilities: { fetchReceipt: { matcher: receiptLink } }
}
