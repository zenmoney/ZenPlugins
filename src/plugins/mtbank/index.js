import { adjustTransactions } from '../../common/transactionGroupHandler'
import { fetchAccounts, fetchTransactions, login } from './api'
import { convertAccount, convertTransaction, filterDuplicates } from './converters'

export async function scrape ({ preferences, fromDate, toDate }) {
  ZenMoney.locale = 'ru'
  const cookies = await login(preferences.phone, preferences.password)

  const accounts = (await fetchAccounts(cookies))
    .map(convertAccount)
    .filter(account => account !== null)

  const transactions = (await fetchTransactions(cookies, accounts, fromDate, toDate))
    .map(transaction => convertTransaction(transaction, accounts))
    .filter(transaction => transaction !== null)

  return {
    accounts,
    transactions: adjustTransactions({ transactions: filterDuplicates(transactions) })
  }
}
