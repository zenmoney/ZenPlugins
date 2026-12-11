import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-simbank-kg'
import { manifest } from '../../statementParsers/statement-simbank-kg/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  emptySelection: 'Выберите PDF-выписку Simbank. Получить её можно в приложении Simbank в настройках карты, в разделе «Выписка по карте».',
  unrecognizedFile: 'Похоже, это не выписка Simbank'
})
