import { adjustTransactions } from '../../common/transactionGroupHandler'
import { ExtendedTransaction, ScrapeFunc } from '../../types/zenmoney'
import { createDeviceUdid, fetchAccounts, fetchTransactions, parseDeviceUdid } from './api'
import { convertAccounts, convertTransactions, mergeOwnTransfers } from './converters'
import { Preferences } from './models'

/** Import Neo Bank Asia card, current and deposit accounts with their statements. */
export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate }) => {
  ZenMoney.locale = 'ru'
  let deviceUdid = parseDeviceUdid(ZenMoney.getData('deviceUdid'))
  if (deviceUdid === undefined) {
    deviceUdid = createDeviceUdid()
    ZenMoney.setData('deviceUdid', deviceUdid)
    ZenMoney.saveData()
  }
  const { session, overview, balances } = await fetchAccounts(preferences, deviceUdid, ZenMoney.getData('session'), session => {
    ZenMoney.setData('session', session)
    ZenMoney.saveData()
  })
  const plans = convertAccounts(overview, balances)
  console.assert(plans.length > 0, 'Neobank returned no supported accounts')
  const transactions: ExtendedTransaction[] = []
  for (const { account, fetchParams } of plans) {
    if (ZenMoney.isAccountSkipped(account.id)) continue
    for (const transaction of convertTransactions(await fetchTransactions(session, fetchParams, fromDate, toDate), account)) {
      if (transaction.date >= fromDate && (toDate == null || transaction.date <= toDate)) transactions.push(transaction)
    }
  }
  return {
    accounts: plans.map(plan => plan.account),
    transactions: adjustTransactions({ transactions, groupHandlers: [mergeOwnTransfers] })
  }
}
