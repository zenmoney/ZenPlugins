import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'
import { receiptUrl } from './code'

export const manifest: ReceiptFetcherManifest = {
  id: 'tatime-al',
  countryCodes: ['AL'],
  capabilities: { fetchReceipt: { matcher: receiptUrl } }
}
