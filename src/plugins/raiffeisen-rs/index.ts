import { ExtendedTransaction, ScrapeFunc } from '../../types/zenmoney'
import { fetchAllAccounts, fetchAccountTransactions, fetchAllCards, fetchAuthorization, fetchCardBalance, fetchCardTransactions, fetchTransactionsInProgress } from './fetchApi'
import { convertAccounts, convertCardTransactions, convertCreditCard, convertTransactionInProgress, convertTransactions, isCreditCard } from './converters'
import { Auth, CreditCard, GetAccountTransactionsResponse, Preferences, RaiffAccount } from './models'
import { adjustTransactions } from '../../common/transactionGroupHandler'

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate }) => {
  toDate = toDate ?? new Date()
  const auth: Auth = await fetchAuthorization(preferences)

  const fetchedAccounts = await fetchAllAccounts(auth)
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

  const creditCards: CreditCard[] = []
  for (const card of (await fetchAllCards(auth)).filter(isCreditCard)) {
    creditCards.push(convertCreditCard(card, await fetchCardBalance(card.CardID, card.CardType, auth)))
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
