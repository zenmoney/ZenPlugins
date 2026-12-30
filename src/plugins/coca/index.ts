import type { Preferences } from './wallets'
import type { PrimaryWallet } from './types'
import { convertCryptoAccount, walletBalances } from './cryptoBalances'
import type { AccountOrCard, ScrapeFunc, Transaction } from '../../types/zenmoney'
import { login, fetchAccounts, fetchTransactions, fetchWallets, walletSettings, wantsBanking } from './api'
import { convertAccounts, convertTransactions } from './converters'

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, isInBackground, fromDate, toDate }) => {
  ZenMoney.locale = 'en'
  const wallets = walletSettings(preferences)
  let primaryWallet: PrimaryWallet | undefined
  const saved = ZenMoney.getData('session')
  const accounts: AccountOrCard[] = []
  const transactions: Transaction[] = []
  if (wantsBanking(preferences.email, saved, wallets)) {
    const banking = await scrapeBanking(saved, preferences.email ?? '', isInBackground, fromDate, toDate)
    primaryWallet = banking.primaryWallet
    accounts.push(...banking.accounts)
    transactions.push(...banking.transactions)
  }
  // The banking response already includes the primary Base wallet at COCA's own USD prices.
  const additional = wallets.filter(wallet => wallet.network !== 'base' || wallet.address !== primaryWallet?.address)
  const balances = additional.length === 0 ? [] : (await fetchWallets(additional)).map(walletBalances)
  accounts.push(convertCryptoAccount(primaryWallet?.balanceUsd ?? 0, balances))
  return { accounts, transactions }
}

async function scrapeBanking (
  saved: unknown, email: string, isInBackground: boolean, fromDate: Date, toDate?: Date
): Promise<{ accounts: AccountOrCard[], transactions: Transaction[], primaryWallet: PrimaryWallet }> {
  const token = await login(saved, email, isInBackground, state => {
    ZenMoney.setData('session', state)
    ZenMoney.saveData()
  })
  const { accounts, fetchParams, primaryWallet } = convertAccounts(await fetchAccounts(token))
  const included = new Set(accounts.filter(account => !ZenMoney.isAccountSkipped(account.id)).map(account => account.id))
  const transactions: Transaction[] = []
  if (included.size > 0) {
    const history = await fetchTransactions(token, fetchParams)
    for (const transaction of convertTransactions(history, accounts, fromDate, toDate)) {
      if (transaction.movements.some(({ account }) => 'id' in account && included.has(account.id))) transactions.push(transaction)
    }
  }
  return { accounts, transactions, primaryWallet }
}
