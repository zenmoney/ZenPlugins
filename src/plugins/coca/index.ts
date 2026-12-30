import type { ScrapeFunc, Transaction } from '../../types/zenmoney'
import { login, fetchAccounts, fetchTransactions } from './api'
import { convertAccounts, convertTransactions } from './converters'

interface Preferences {
  email: string
}

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, isInBackground, fromDate, toDate }) => {
  ZenMoney.locale = 'en'
  const saved = ZenMoney.getData('session')
  const token = await login(saved, preferences.email, isInBackground, state => {
    ZenMoney.setData('session', state)
    ZenMoney.saveData()
  })
  const { accounts, fetchParams, cryptoAccount } = convertAccounts(await fetchAccounts(token))
  const included = new Set(accounts.filter(account => !ZenMoney.isAccountSkipped(account.id)).map(account => account.id))
  const transactions: Transaction[] = []
  if (included.size > 0) {
    const history = await fetchTransactions(token, fetchParams)
    for (const transaction of convertTransactions(history, accounts, fromDate, toDate)) {
      if (transaction.movements.some(({ account }) => 'id' in account && included.has(account.id))) transactions.push(transaction)
    }
  }
  return { accounts: [...accounts, cryptoAccount], transactions }
}
