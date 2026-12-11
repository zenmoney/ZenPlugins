import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-eubank-kz'
import { manifest } from '../../statementParsers/statement-eubank-kz/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  howTo: 'eubank',
  emptySelection: 'Выберите один или несколько файлов в формате .pdf',
  unrecognizedFile: 'Похоже, это не выписка Евразийского Банка'
})
