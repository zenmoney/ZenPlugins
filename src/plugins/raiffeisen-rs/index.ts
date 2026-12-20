import { ExtendedTransaction, ScrapeFunc } from '../../types/zenmoney'
import { fetchAccountTransactions, fetchAllCards, fetchCardBalances, fetchCardTransactions, fetchTransactionsInProgress, CardBalanceUnavailableError } from './fetchApi'
import { authenticateAndFetchAccounts, parseAuth } from './api'
import { addDebitCardSyncIds, convertAccounts, convertCardTransactions, convertCreditCard, convertTransactionInProgress, convertTransactions, isCreditCard } from './converters'
import { Auth, CreditCard, GetAccountTransactionsResponse, Preferences, RaiffAccount } from './models'
import { uniqBy } from 'lodash'
import { adjustTransactions } from '../../common/transactionGroupHandler'

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate, isInBackground }) => {
  ZenMoney.locale = 'en'
  toDate = toDate ?? new Date()
  const saveAuth = (auth: Auth): void => {
    ZenMoney.setData('auth', auth)
    ZenMoney.saveData()
  }
  const { auth, accounts: fetchedAccounts } = await authenticateAndFetchAccounts(preferences, parseAuth(ZenMoney.getData('auth')), isInBackground, saveAuth)

  const accounts: RaiffAccount[] = convertAccounts(fetchedAccounts)
  const transactions: ExtendedTransaction[] = []

  const uniqueAccountIds = fetchedAccounts
    .map(account => account.AccountNumber)
    .filter((value, index, array) => array.indexOf(value) === index)

  const apiTransactions: GetAccountTransactionsResponse[] = []
  for (const accountNumber of uniqueAccountIds) {
    if (accounts.some(account => account.id.startsWith(accountNumber) && ZenMoney.isAccountSkipped(account.id))) {
      continue
    }

    const productCoreID = accounts.filter(account => account.id.startsWith(accountNumber))[0].ProductCodeCore
    apiTransactions.push(...await fetchAccountTransactions(accountNumber, productCoreID, auth, fromDate, toDate))

    const transactionsInProgress = await fetchTransactionsInProgress(accountNumber, auth)
    for (const transaction of transactionsInProgress) {
      transactions.push(convertTransactionInProgress(transaction, accountNumber))
    }
  }

  transactions.push(...convertTransactions(apiTransactions))

  const cards = uniqBy(await fetchAllCards(auth), card => card.CardID)
  const creditCards: CreditCard[] = []
  for (const card of cards) {
    let balances
    try {
      balances = await fetchCardBalances(card.CardID, card.CardType, auth)
    } catch (e) {
      if (e instanceof CardBalanceUnavailableError) {
        console.debug('skipping card balance unavailable for card type', card.CardType, e.message)
        continue
      }
      throw e
    }
    if (isCreditCard(card)) {
      assert(balances.length === 1, 'unexpected credit card balances count', balances.length)
      creditCards.push(convertCreditCard(card, balances[0]))
    } else {
      addDebitCardSyncIds(accounts, balances)
    }
  }
  const now = new Date()
  for (const creditCard of creditCards) {
    accounts.push(creditCard.account)
    if (ZenMoney.isAccountSkipped(creditCard.account.id)) {
      continue
    }
    const cardTransactions = await fetchCardTransactions(creditCard.cardID, creditCard.cardType, auth, fromDate, toDate)
    transactions.push(...convertCardTransactions(cardTransactions, creditCard.account, now))
  }

  return {
    accounts,
    transactions: adjustTransactions({ transactions })
  }
}
