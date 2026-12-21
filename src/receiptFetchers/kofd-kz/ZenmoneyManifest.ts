import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'

export const manifest: ReceiptFetcherManifest = {
  id: 'kofd-kz',
  countryCodes: ['KZ'],
  capabilities: { fetchReceipt: { matcher: /consumer\.kofd\.kz|cabinet\.kofd\.kz|^https?:\/\/webcheck\.kz\/ui\/find\?/ } }
}
