import { ScrapeFunc, Transaction } from '../../types/zenmoney'
import { fetchAccounts, fetchTransactions, login, logout } from './api'
import { convertAccounts, convertTransaction } from './converters'
import { Preferences } from './models'

/** Import VCB Digibank current accounts with linked debit cards and their booked history. */
export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate, isInBackground }) => {
  ZenMoney.locale = 'vi'
  const connection = await login(preferences, ZenMoney.getData('auth'), auth => {
    ZenMoney.setData('auth', auth)
    ZenMoney.saveData()
  }, isInBackground)
  const plans = convertAccounts(await fetchAccounts(connection))
  console.assert(plans.length > 0, 'VCB returned no supported accounts')
  const transactions: Transaction[] = []
  for (const { account, fetchParams } of plans) {
    if (ZenMoney.isAccountSkipped(account.id)) continue
    for (const raw of await fetchTransactions(connection, fetchParams, fromDate, toDate)) {
      const transaction = convertTransaction(raw, account)
      if (transaction.date >= fromDate && (toDate == null || transaction.date <= toDate)) transactions.push(transaction)
    }
  }
  await logout(connection)
  return { accounts: plans.map(plan => plan.account), transactions }
}
