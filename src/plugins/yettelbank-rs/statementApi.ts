import { parsePdf } from '../../common/pdfUtils'
import { ui } from '../../common/ui'
import { TemporaryError } from '../../errors'
import { ParsedStatement } from './models'
import { isYettelStatement, parseStatement } from './statementParser'

export async function readStatements (): Promise<ParsedStatement[]> {
  const blobs = await ui.pickDocuments({ mimeTypes: ['application/pdf'], allowMultipleSelection: true })
  if (blobs.length === 0) {
    throw new TemporaryError('Select one or more Yettel Bank statement files in PDF format')
  }
  const statements: ParsedStatement[] = []
  // Every selected file must be read and parsed before anything is returned.
  for (const blob of blobs) {
    const { text } = await parsePdf(blob)
    if (!isYettelStatement(text)) {
      throw new TemporaryError('This does not look like a Yettel Bank statement')
    }
    statements.push(...parseStatement(text))
  }
  return statements
}
