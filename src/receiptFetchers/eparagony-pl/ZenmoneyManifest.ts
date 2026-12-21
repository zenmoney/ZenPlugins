import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'
import { receiptUrl } from './code'

export const manifest: ReceiptFetcherManifest = {
  id: 'eparagony-pl',
  countryCodes: ['PL'],
  capabilities: { fetchReceipt: { matcher: receiptUrl } }
}
