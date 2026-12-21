import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'
import { receiptUrl } from './code'

export const manifest: ReceiptFetcherManifest = {
  id: 'aofd-kz',
  countryCodes: ['KZ'],
  capabilities: { fetchReceipt: { matcher: receiptUrl } }
}
