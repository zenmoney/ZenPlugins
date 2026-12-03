import { ScrapeFunc } from '../../types/zenmoney'
import { convertAccounts, convertTransactions } from './converters'
import { parseStatementsFromFiles, pickStatementDocuments } from './api'
import { Preferences } from './models'

export const scrape: ScrapeFunc<Preferences> = async () => {
  ZenMoney.locale = 'sr'

  // Manual file import: emit every operation in the picked statement(s).
  // fromDate/toDate/isFirstRun must not truncate the selected files.
  const blobs = await pickStatementDocuments()
  const statements = await parseStatementsFromFiles(blobs)

  return {
    accounts: convertAccounts(statements),
    transactions: convertTransactions(statements)
  }
}
