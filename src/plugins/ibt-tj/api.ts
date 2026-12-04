import { parsePdf } from '../../common/pdfUtils'
import { ui } from '../../common/ui'
import { TemporaryError } from '../../errors'
import { ParsedStatement } from './models'
import { isIbtDocument, parseStatement } from './parser-pdf'

const PDF_MIME_TYPE = 'application/pdf'

export type PdfReader = (file: Blob) => Promise<{ text: string }>

// Asks the user for IBT24 statement PDFs and parses all of them.
// In the background the host rejects the file picker with UserInteractionError,
// which propagates unchanged.
export async function readStatements (readPdf: PdfReader = parsePdf): Promise<ParsedStatement[]> {
  const files = await ui.pickDocuments({ mimeTypes: [PDF_MIME_TYPE], allowMultipleSelection: true })
  if (files.length === 0) {
    throw new TemporaryError('Выберите PDF-файл выписки IBT24, чтобы импортировать операции.')
  }
  for (const { type } of files) {
    // Android pickers may report an empty MIME type; the content is validated below
    if (type !== '' && type !== PDF_MIME_TYPE) {
      throw new TemporaryError('Выписка должна быть в формате PDF. Сохраните выписку из приложения IBT24 в PDF и выберите её снова.')
    }
  }

  const statements: ParsedStatement[] = []
  for (const file of files) {
    const { text } = await readPdf(file)
    if (!isIbtDocument(text)) {
      throw new TemporaryError('Выбранный файл не является выпиской IBT. Сформируйте выписку по счёту в приложении IBT24 и выберите её PDF-файл.')
    }
    statements.push(...parseStatement(text))
  }
  return statements
}
