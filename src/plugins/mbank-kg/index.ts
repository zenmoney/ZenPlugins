import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/excel'
import { parseStatements } from '../../statementParsers/statement-mbank-kg'
import { manifest } from '../../statementParsers/statement-mbank-kg/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  emptySelection: 'Выберите один или несколько файлов выписки MBank в формате .xls/.xlsx',
  unrecognizedFile: 'Похоже, это не выписка MBank'
})
