import { restoreCookies, saveCookies } from '../../common/network'
import { adjustTransactions } from '../../common/transactionGroupHandler'
import { ExtendedTransaction, ScrapeFunc } from '../../types/zenmoney'
import { fetchProducts, fetchTransactions, login } from './api'
import { convertAccounts, convertTransactions } from './converters'
import { trustBankCertificates } from './fetchApi'
import { Auth, Preferences } from './models'

/** Import UP Online (Bank BelVEB) current accounts with their cards and deposits, with the history of the last year and earlier. */
export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate, isInBackground }) => {
  ZenMoney.locale = 'ru'
  await trustBankCertificates()
  await restoreCookies()
  const connection = await login(preferences, ZenMoney.getData('auth'), async (auth: Auth) => {
    ZenMoney.setData('auth', auth)
    await saveCookies()
  }, isInBackground)
  await saveCookies()

  const { accounts, deposits, customerNames } = await fetchProducts(connection)
  const plans = convertAccounts(accounts, deposits)
  console.assert(plans.length > 0, 'UP Online returned no accounts')
  const transactions: ExtendedTransaction[] = []
  for (const { account, fetchParams } of plans) {
    if (ZenMoney.isAccountSkipped(account.id)) continue
    for (const transaction of convertTransactions(await fetchTransactions(connection, fetchParams, fromDate, toDate ?? undefined), account, customerNames)) {
      if (transaction.date >= fromDate && (toDate == null || transaction.date <= toDate)) transactions.push(transaction)
    }
  }
  await saveCookies()
  return { accounts: plans.map(plan => plan.account), transactions: adjustTransactions({ transactions }) }
}
