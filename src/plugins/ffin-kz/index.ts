import { createStatementScraper } from '../../common/statementScraper'
import { parseDocument } from '../../documentParsers/pdf-text'
import { createParser } from '../../statementParsers/statement-ffin-kz/parser'
import { manifest } from '../../statementParsers/statement-ffin-kz/ZenmoneyManifest'
import type { ScrapeFunc } from '../../types/zenmoney'
import type { Preferences } from './models'

export const scrape: ScrapeFunc<Preferences> = async args => {
  const { shouldScrapeCashbacks, reconfigureCashbacks } = args.preferences
  const importStatements = createStatementScraper({
    manifest,
    parseDocument,
    parseStatements: createParser({ requireAllFiles: true, allowCashbackSetup: true, shouldScrapeCashbacks, reconfigureCashbacks }),
    howTo: 'ffin-kz',
    emptySelection: 'Выберите один или несколько файлов в формате .pdf',
    unrecognizedFile: 'Похоже, это не выписка Freedom Bank KZ'
  })
  return await importStatements(args)
}
