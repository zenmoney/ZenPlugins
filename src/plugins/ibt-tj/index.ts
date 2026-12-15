import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { parseStatements } from '../../statementParsers/statement-ibt-tj'
import { manifest } from '../../statementParsers/statement-ibt-tj/ZenmoneyManifest'

export const scrape = createStatementScraper({
  manifest,
  parseDocument,
  parseStatements,
  emptySelection: 'Выберите PDF-файл выписки IBT24, чтобы импортировать операции.',
  unrecognizedFile: 'Выбранный файл не является выпиской IBT. Сформируйте выписку по счёту в приложении IBT24 и выберите её PDF-файл.'
})
