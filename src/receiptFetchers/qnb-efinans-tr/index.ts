import { isQrCode } from '../../common/receiptFetcher/receipt'
import { UserInteractionError } from '../../errors'
import type { FetchReceipt, FetchReceiptResult } from '../../types/receiptFetcher'
import { invoiceUrl } from './code'
import { convertReceipt } from './converters'
import { fetchInvoice } from './fetchApi'

export async function fetchReceipt ({ code, isInBackground }: Parameters<FetchReceipt>[0]): Promise<FetchReceiptResult> {
  if (!isQrCode(code)) return { status: 'notApplicable' }
  const match = code.value.match(invoiceUrl)
  if (match === null) return { status: 'notApplicable' }

  ZenMoney.locale = 'tr'
  if (isInBackground) throw new UserInteractionError()

  const source = await fetchInvoice(code.value)
  const receipt = convertReceipt(source)
  console.assert(receipt.id === match[2] && receipt.merchant?.identifiers?.some(id => id.scheme === 'VKN' && id.value === match[1]) === true,
    'Invoice does not match the scanned ETTN and seller VKN')
  return { status: 'found', receipt }
}
