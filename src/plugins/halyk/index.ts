import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-halyk-kz'
import { manifest } from '../../statementParsers/statement-halyk-kz/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  howTo: 'halyk',
  emptySelection: 'Выберите один или несколько файлов в формате .pdf',
  unrecognizedFile: 'Похоже, это не выписка Halyk Bank'
})
