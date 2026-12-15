import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-oplati-by'
import { manifest } from '../../statementParsers/statement-oplati-by/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  emptySelection: 'Выберите PDF-выписку по операциям кошелька «Оплати».',
  unrecognizedFile: 'Выберите выписку в формате PDF.'
})
