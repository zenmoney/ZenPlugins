import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-fortebank-kz'
import { manifest } from '../../statementParsers/statement-fortebank-kz/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  locale: 'en',
  emptySelection: 'Select at least one ForteBank PDF statement.',
  unrecognizedFile: 'The document is not recognized as a ForteBank statement. Please select a ForteBank PDF.'
})
