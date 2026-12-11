import { ScrapeFunc, Transaction } from '../../types/zenmoney'
import { fetchAccounts, fetchDebitCardDetails, fetchTransactions, login, logout } from './api'
import { convertAccounts, convertTransactions } from './converters'
import { Preferences } from './models'

/** Import BIDV SmartBanking current accounts with their linked debit cards and booked history. */
export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate, isInBackground }) => {
  ZenMoney.locale = 'vi'
  const connection = await login(preferences, ZenMoney.getData('auth'), auth => {
    ZenMoney.setData('auth', auth)
    ZenMoney.saveData()
  }, isInBackground)
  const plans = convertAccounts(await fetchAccounts(connection), await fetchDebitCardDetails(connection))
  console.assert(plans.length > 0, 'BIDV returned no supported accounts')
  const transactions: Transaction[] = []
  for (const { account, fetchParams, holderName } of plans) {
    if (ZenMoney.isAccountSkipped(account.id)) continue
    for (const transaction of convertTransactions(await fetchTransactions(connection, fetchParams, fromDate), account, holderName)) {
      if (transaction.date >= fromDate && (toDate == null || transaction.date <= toDate)) transactions.push(transaction)
    }
  }
  await logout(connection)
  return { accounts: plans.map(plan => plan.account), transactions }
}
