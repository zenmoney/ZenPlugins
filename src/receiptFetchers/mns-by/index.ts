import { isQrCode } from '../../common/receiptFetcher/receipt'
import { UserInteractionError } from '../../errors'
import get from '../../types/get'
import type { FetchReceipt, FetchReceiptResult } from '../../types/receiptFetcher'
import { receiptUid } from './code'
import { convertReceipt } from './converters'
import { fetchReceiptResponse } from './fetchApi'

export async function fetchReceipt ({ code, transactionDate, isInBackground }: Parameters<FetchReceipt>[0]): Promise<FetchReceiptResult> {
  if (!isQrCode(code)) return { status: 'notApplicable' }
  const match = code.value.match(receiptUid)
  if (match === null) return { status: 'notApplicable' }
  const uid = match[1] ?? match[2]
  if (transactionDate !== undefined) {
    const day = new Date(transactionDate + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(transactionDate) || isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== transactionDate) return { status: 'notApplicable' }
  }

  ZenMoney.locale = 'ru'
  if (isInBackground) throw new UserInteractionError()
  const result = await fetchReceiptResponse(uid, transactionDate ?? null)
  const status = get(result, 'data.status')
  assert(get(result, 'status') === 'success', 'Unexpected MNS receipt response')
  if (status === 'incorrect') return { status: 'notFound' }
  assert(status === 'success', 'Unexpected MNS receipt result')
  const receipt = convertReceipt(get(result, 'data.message'))
  // Observed QR codes include lowercase hex. The captured buyer form receipts use uppercase.
  const sameHex = /^[a-f0-9]{24}$/i.test(uid) && receipt.id?.toUpperCase() === uid.toUpperCase()
  assert(receipt.id === uid || sameHex, 'Retrieved receipt does not match the requested identifier')
  return { status: 'found', receipt }
}
