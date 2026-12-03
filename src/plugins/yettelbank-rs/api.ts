import { TemporaryError } from '../../errors'
import { parsePdf } from '../../common/pdfUtils'
import { ParsedStatement } from './models'
import { parseStatement } from './parser'

const SUPPORTED_MIME_TYPES = ['application/pdf']
const MAX_FILE_SIZE = 5 * 1000 * 1000

export async function pickStatementDocuments (): Promise<Blob[]> {
  const blobs = await ZenMoney.pickDocuments(SUPPORTED_MIME_TYPES, true)
  if (blobs.length === 0) {
    throw new TemporaryError('Izaberite jedan ili više PDF izvoda Yettel Bank')
  }
  return blobs
}

export function validateDocuments (blobs: Blob[]): void {
  for (const { size, type } of blobs) {
    // Android pickers often report an empty MIME type — accept it and let the parser decide
    if (type !== '' && !SUPPORTED_MIME_TYPES.includes(type)) {
      throw new TemporaryError('Izvod mora biti u PDF formatu')
    }
    if (size >= MAX_FILE_SIZE) {
      throw new TemporaryError('Maksimalna veličina fajla je 5 MB')
    }
  }
}

export async function parseStatementsFromFiles (
  blobs: Blob[],
  parsePdfFn: typeof parsePdf = parsePdf
): Promise<ParsedStatement[]> {
  validateDocuments(blobs)
  const statements: ParsedStatement[] = []
  for (const blob of blobs) {
    let text: string
    try {
      text = (await parsePdfFn(blob)).text
    } catch (e) {
      throw new TemporaryError('Nije moguće pročitati PDF fajl')
    }
    statements.push(...parseStatement(text))
  }
  return statements
}
