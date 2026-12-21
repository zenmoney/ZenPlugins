import { receiptUrl } from './code'
import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'

export const manifest: ReceiptFetcherManifest = {
  id: 'wipon-kz',
  countryCodes: ['KZ'],
  capabilities: { fetchReceipt: { matcher: receiptUrl } }
}
