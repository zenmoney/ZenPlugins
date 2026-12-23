import { ScrapeFunc } from '../../types/zenmoney'
import { fetchWallet, fetchWalletHistory, parseSavedAuth, withSession } from './api'
import { convertAccount, convertTransactions } from './converters'
import { Auth, Preferences } from './models'

function saveAuth (auth: Auth): void {
  ZenMoney.setData('auth', auth)
  ZenMoney.saveData()
}

/** Import the BYN wallet of the "АЗС + Malanka" application: its balance, top-ups and charging paid from it. */
export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate, isInBackground }) => {
  ZenMoney.locale = 'ru'
  const session = { preferences, savedAuth: parseSavedAuth(ZenMoney.getData('auth')), isInBackground, persistAuth: saveAuth }
  return await withSession(session, async auth => {
    const account = convertAccount(await fetchWallet(auth))
    if (ZenMoney.isAccountSkipped(account.id)) {
      return { accounts: [account], transactions: [] }
    }
    const history = await fetchWalletHistory(auth, fromDate, toDate ?? new Date())
    return { accounts: [account], transactions: convertTransactions(history, account.id) }
  })
}
