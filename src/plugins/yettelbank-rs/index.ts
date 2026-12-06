import { Account, ScrapeFunc, Transaction } from '../../types/zenmoney'
import { fetchAccounts, fetchTransactions, login } from './api'
import { convertAccounts, convertTransaction } from './converters'
import { Auth, Preferences } from './models'
import { readStatements } from './statementApi'
import { convertAccounts as convertStatementAccounts, convertTransactions as convertStatementTransactions } from './statementConverters'

// The file selection defines the imported period: fromDate/toDate and the first-run state do not truncate it.
async function scrapeStatements (): Promise<{ accounts: Account[], transactions: Transaction[] }> {
  ZenMoney.locale = 'en'
  const statements = await readStatements()
  const accounts = convertStatementAccounts(statements)
  const skippedIds = new Set(accounts.filter(account => ZenMoney.isAccountSkipped(account.id)).map(account => account.id))
  // A transfer touching an included account stays; only operations affecting skipped accounts alone are dropped.
  const transactions = convertStatementTransactions(statements).filter(transaction => {
    const ids = transaction.movements.flatMap(movement => 'id' in movement.account ? [movement.account.id] : [])
    return !(ids.length > 0 && ids.every(id => skippedIds.has(id)))
  })
  return { accounts, transactions }
}

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate }) => {
  if (preferences.source === 'pdf') {
    return await scrapeStatements()
  }
  toDate = toDate ?? new Date()
  const session = await login(preferences, ZenMoney.getData('auth') as Auth | undefined)
  ZenMoney.setData('auth', session.auth)
  ZenMoney.saveData()

  const accounts: Account[] = []
  const transactions: Transaction[] = []
  await Promise.all(convertAccounts(await fetchAccounts(session)).map(async ({ account, products }) => {
    accounts.push(account)
    if (ZenMoney.isAccountSkipped(account.id)) {
      return
    }
    await Promise.all(products.map(async product => {
      const apiTransactions = await fetchTransactions(session, product.id, account.instrument, fromDate, toDate ?? new Date())
      for (const apiTransaction of apiTransactions) {
        transactions.push(convertTransaction(apiTransaction, account))
      }
    }))
  }))
  return {
    accounts,
    transactions
  }
}
