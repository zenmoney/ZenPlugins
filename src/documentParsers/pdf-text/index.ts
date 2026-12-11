import type { ParseDocument, ParsedDocument } from '..'
import { parsePdf } from '../../common/pdfUtils'

export const parseDocument: ParseDocument<ParsedDocument<'pdf-text'>> = async ({ blob }) => {
  if (blob.type !== 'application/pdf') return null
  const { text } = await parsePdf(blob)
  return { documentParserId: 'pdf-text', text }
}
