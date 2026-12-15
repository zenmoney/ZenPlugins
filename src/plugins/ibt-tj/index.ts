import { ScrapeFunc } from '../../types/zenmoney'
import { readStatements } from './api'
import { convertAccounts, convertTransactions } from './converters'
import { Preferences } from './models'

// File import: every operation of the selected statements is imported on every run,
// independently of fromDate/toDate and isFirstRun.
export const scrape: ScrapeFunc<Preferences> = async () => {
  ZenMoney.locale = 'ru'

  const statements = await readStatements()
  const accounts = convertAccounts(statements)
  const transactions = convertTransactions(statements, accounts)
    .filter(transaction => transaction.movements.some(movement =>
      'id' in movement.account && !ZenMoney.isAccountSkipped(movement.account.id)))

  return { accounts, transactions }
}
