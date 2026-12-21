import type { ReceiptFetcherManifest } from '../../types/receiptFetcher'

export const manifest: ReceiptFetcherManifest = {
  id: 'mapr-me',
  countryCodes: ['ME'],
  capabilities: { fetchReceipt: { matcher: /^https?:\/\/(?:mapr\.tax\.gov\.me[/?#]|efi\.tax\.gov\.me\/ic\/#\/verify\?)/i } }
}
