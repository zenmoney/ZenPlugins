import { parsePdf } from '../../common/pdfUtils'
import { isQrCode } from '../../common/receiptFetcher/receipt'
import type { FetchReceipt, FetchReceiptResult } from '../../types/receiptFetcher'
import { receiptLink } from './code'
import { convertReceipt } from './converters'
import { fetchReceiptPdf } from './fetchApi'

export async function fetchReceipt ({ code }: Parameters<FetchReceipt>[0]): Promise<FetchReceiptResult> {
  if (!isQrCode(code)) return { status: 'notApplicable' }
  const match = code.value.match(receiptLink)
  if (match === null) return { status: 'notApplicable' }

  ZenMoney.locale = 'de'
  const url = code.value.startsWith('https://') ? code.value : 'https://' + code.value
  const bytes = await fetchReceiptPdf(url)
  const { text } = await parsePdf({ arrayBuffer: async () => bytes })
  return { status: 'found', receipt: convertReceipt(text, match[1]) }
}
