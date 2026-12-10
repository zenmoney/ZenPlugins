import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-kaspi-kz'
import { manifest } from '../../statementParsers/statement-kaspi-kz/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  howTo: 'kaspi',
  emptySelection: 'Выберите один или несколько файлов в формате .pdf',
  unrecognizedFile: 'Похоже, это не выписка Kaspi'
})
