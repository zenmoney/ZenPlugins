import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-yettelbank-rs'
import { manifest } from '../../statementParsers/statement-yettelbank-rs/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  locale: 'sr',
  emptySelection: 'Izaberite jedan ili više PDF izvoda Yettel Bank',
  unrecognizedFile: 'Izabrani fajl nije izvod Yettel Bank'
})
