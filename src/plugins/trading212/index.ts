import { ScrapeFunc } from '../../types/zenmoney'
import { convertAccount, convertCurrencyAccounts, convertTransactions } from './converters'
import { fetchAccount, fetchTransactions } from './api'
import { Preferences } from './models'

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate }) => {
  const accountSummary = await fetchAccount(preferences)
  const operations = await fetchTransactions(preferences, fromDate, toDate)
  const { account, card } = convertAccount(accountSummary)
  const currencyAccounts = convertCurrencyAccounts(accountSummary, operations)
  const transactions = convertTransactions(
    operations,
    account.id,
    card.id,
    account.instrument,
    preferences
  )

  return {
    accounts: [account, card, ...currencyAccounts],
    transactions
  }
}
