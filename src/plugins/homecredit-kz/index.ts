import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-homecredit-kz'
import { manifest } from '../../statementParsers/statement-homecredit-kz/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  emptySelection: 'Выберите один или несколько файлов в формате .pdf',
  unrecognizedFile: 'Похоже, это не выписка Home Credit Bank (Kazakhstan)'
})
