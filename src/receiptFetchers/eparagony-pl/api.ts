import get from '../../types/get'
import { fetchDocuments } from './fetchApi'
import { receiptUrl } from './code'

export async function fetchReceipt (code: string): Promise<{ status: 'found', data: unknown } | { status: 'notApplicable' }> {
  const match = code.match(receiptUrl)
  if (match === null) return { status: 'notApplicable' }
  const documents = get(await fetchDocuments(match[1]), 'documents')
  assert(Array.isArray(documents) && documents.length > 0, 'Missing eparagony documents')
  const receipts = documents.filter((doc: unknown) => get(doc, 'documentType') === 'RECEIPT')
  assert(receipts.length === 1, 'Expected one eparagony receipt')
  const data: unknown = receipts[0]
  if (get(data, 'isFiscal') === false) return { status: 'notApplicable' }
  assert(get(data, 'isFiscal') === true && get(data, 'isIssued') === true && get(data, 'canUserAccessCrkDocumentContent') === true, 'Fiscal receipt is unavailable')
  return { status: 'found', data }
}
