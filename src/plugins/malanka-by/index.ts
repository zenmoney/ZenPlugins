import { ScrapeFunc } from '../../types/zenmoney'
import { fetchWalletBalance, fetchWalletHistory, parseSavedAuth, withSession } from './api'
import { convertAccount, convertTransactions } from './converters'
import { Auth, Preferences } from './models'

function saveAuth (auth: Auth): void {
  ZenMoney.setData('auth', auth)
  ZenMoney.saveData()
}

/** Import the Malanka BYN wallet: its balance, top-ups and operations paid from it. */
export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate }) => {
  ZenMoney.locale = 'ru'
  // The history endpoints need an explicit end; the current moment covers every recorded operation.
  const historyEnd = toDate ?? new Date()
  return await withSession(preferences, parseSavedAuth(ZenMoney.getData('auth')), saveAuth, async auth => {
    const account = convertAccount(auth.userId, await fetchWalletBalance(auth))
    if (ZenMoney.isAccountSkipped(account.id)) {
      return { accounts: [account], transactions: [] }
    }
    const history = await fetchWalletHistory(auth, fromDate, historyEnd)
    return { accounts: [account], transactions: convertTransactions(history, account.id) }
  })
}
