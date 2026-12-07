import { ScrapeFunc } from '../../types/zenmoney'
import { convertAccounts, convertTransactions } from './converters'
import { parseStatementsFromFiles, pickStatementDocuments } from './api'
import { Preferences } from './models'

export const scrape: ScrapeFunc<Preferences> = async () => {
  ZenMoney.locale = 'sr'

  const blobs = await pickStatementDocuments()
  const statements = await parseStatementsFromFiles(blobs)

  const accounts = convertAccounts(statements)
  const skippedIds = new Set(accounts.filter(account => ZenMoney.isAccountSkipped(account.id)).map(account => account.id))
  // A transfer touching an included account stays; only operations of skipped accounts alone are dropped.
  const transactions = convertTransactions(statements).filter(transaction => {
    const ids = transaction.movements.flatMap(movement => 'id' in movement.account ? [movement.account.id] : [])
    return !(ids.length > 0 && ids.every(id => skippedIds.has(id)))
  })
  return { accounts, transactions }
}
