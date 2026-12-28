import { ScrapeFunc } from '../../types/zenmoney'
import { fetchChargingSessions, fetchPayments, fetchWallets, withAuth } from './api'
import { convertAccount, convertTransactions } from './converters'
import { Auth, Preferences } from './models'
import { parseSavedAuth } from './oauth'

function saveAuth (auth: Auth): void {
  ZenMoney.setData('auth', auth)
  ZenMoney.saveData()
}

/** Import the BatteryFly BYN wallet with its operations; PowerBank kilowatts are not imported. */
export const scrape: ScrapeFunc<Preferences> = async ({ fromDate, toDate }) => {
  ZenMoney.locale = 'ru'
  // The history endpoints need an explicit end; the current moment covers every recorded operation.
  const historyEnd = toDate ?? new Date()
  return await withAuth(parseSavedAuth(ZenMoney.getData('auth')), saveAuth, async auth => {
    const account = convertAccount(await fetchWallets(auth))
    if (ZenMoney.isAccountSkipped(account.id)) {
      return { accounts: [account], transactions: [] }
    }
    const [payments, sessions] = await Promise.all([
      fetchPayments(auth, fromDate, historyEnd),
      fetchChargingSessions(auth, fromDate, historyEnd)
    ])
    return { accounts: [account], transactions: convertTransactions(payments, sessions, account.id) }
  })
}
