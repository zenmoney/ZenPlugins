import { Account, ExtendedTransaction, ScrapeFunc, Transaction } from '../../types/zenmoney'
import { registerWebDevice, fetchAccounts, fetchTransactions, login } from './api'
import { fetchCards, fetchDeposits, fetchLoans, fetchBlockedTransactions, getTransactionDetail } from './fetchApi'
import { convertAccounts, convertTransaction, getAccountNumberToAccountMapping, mergeForeignCurrencyPairs } from './converters'
import { Auth, Preferences, Transaction as CredoTransaction } from './models'
import { adjustTransactions } from '../../common/transactionGroupHandler'
import { getOptNumber } from '../../types/get'
import { deduplicateTransactions } from './deduplicateTransactions'

function saveAuth (auth: Auth): void {
  ZenMoney.setData('auth', auth)
  ZenMoney.saveData()
}

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, isInBackground }) => {
  ZenMoney.locale = 'en'
  const saved = ZenMoney.getData('auth')
  const session = await login(preferences, saved, isInBackground, ZenMoney.getData('deviceId'))
  if (session.auth !== saved) saveAuth(session.auth)
  if (!isInBackground && preferences.trustWebDevice !== false) {
    const registered = await registerWebDevice(session)
    if (registered !== undefined) saveAuth(registered)
  }

  const transactions: Array<{ apiTransaction: CredoTransaction, transaction: ExtendedTransaction }> = []

  const credoAccounts = await fetchAccounts(session)
  const credoCards = await fetchCards(session)
  const credoDeposits = await fetchDeposits(session)
  const credoLoans = await fetchLoans(session)
  const accounts: Account[] = convertAccounts(credoAccounts, credoCards, credoDeposits, credoLoans)
  const numberToAccount = getAccountNumberToAccountMapping(accounts)

  const blockedTransactions = await fetchBlockedTransactions(session, fromDate)
  const blockedTransactionsByAccountId = new Map()

  for (const t of blockedTransactions) {
    const transactionDetail = await getTransactionDetail(session, t.stmtEntryId)
    const accountNumber = transactionDetail.accountNumber + transactionDetail.currency
    const account = numberToAccount.get(accountNumber)
    if (account !== null && account !== undefined) {
      const transactionsList = blockedTransactionsByAccountId.get(account.id)
      if (transactionsList !== null && transactionsList !== undefined) {
        blockedTransactionsByAccountId.set(account.id, transactionsList.concat(t))
      } else {
        blockedTransactionsByAccountId.set(account.id, [t])
      }
    }
  }

  for (const account of accounts) {
    if (ZenMoney.isAccountSkipped(account.id)) {
      continue
    }
    console.log('>>> Getting transactions for account: ' + (account.id ?? ''))
    const apiTransactions = await fetchTransactions(session, account.id, fromDate)
    for (const apiTransaction of apiTransactions) {
      transactions.push({
        apiTransaction,
        transaction: convertTransaction(apiTransaction, account)
      })
    }
    console.log('>>> converting blocked transactions')
    const transactionsBlockedForAccount = blockedTransactionsByAccountId.get(account.id)
    if (transactionsBlockedForAccount != null) {
      console.log(`>> found ${getOptNumber(transactionsBlockedForAccount, 'length') ?? 'undefined'} blocked transactions for account ${account.id}`)
      for (const blockedTransaction of transactionsBlockedForAccount) {
        transactions.push({
          apiTransaction: blockedTransaction,
          transaction: convertTransaction(blockedTransaction, account)
        })
      }
    }
  }

  const deduplicatedTransactions: Transaction[] = deduplicateTransactions(transactions)

  return { accounts, transactions: adjustTransactions({ transactions: mergeForeignCurrencyPairs(deduplicatedTransactions) }) }
}
