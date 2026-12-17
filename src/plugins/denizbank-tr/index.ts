import { Account, ExtendedTransaction, ScrapeFunc } from '../../types/zenmoney'
import { Session, Preferences, createDenizBankApi, CardTransaction } from './api'
import { convertAccounts, convertTransactions, groupTransfers } from './converters'

function parseSessionData (data: unknown): Session | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  const session = data as Record<string, unknown>
  if (typeof session.clientId !== 'string' || typeof session.token !== 'string' ||
    typeof session.encryptionKey !== 'string' || (typeof session.createdDate !== 'string' && !(session.createdDate instanceof Date)) ||
    typeof session.timeoutSeconds !== 'number' || !Number.isFinite(session.timeoutSeconds) || session.timeoutSeconds <= 0) return undefined
  const createdDate = new Date(session.createdDate instanceof Date ? session.createdDate.valueOf() : session.createdDate)
  if (!Number.isFinite(createdDate.valueOf())) return undefined
  return { clientId: session.clientId, token: session.token, encryptionKey: session.encryptionKey, createdDate, timeoutSeconds: session.timeoutSeconds }
}

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, fromDate, toDate, isInBackground }) => {
  ZenMoney.locale = 'tr'
  const saveSession = (session: Session): void => {
    ZenMoney.setData('session', session)
    ZenMoney.saveData()
  }
  const denizBankApi = createDenizBankApi(saveSession)
  let session = parseSessionData(ZenMoney.getData('session'))
  session = await denizBankApi.login(preferences, isInBackground, session)

  saveSession(session)

  const cards = await denizBankApi.fetchCards(session)
  const cardTransactions: Array<CardTransaction & { cardLastFourDigits: string }> = []

  for (const card of cards) {
    const transactions = await denizBankApi.fetchCardTransactions(session, card.guid, fromDate, toDate)

    if (transactions != null) {
      cardTransactions.push(...transactions.map(t => ({ ...t, cardLastFourDigits: card.maskedCardNumber.slice(-4) })))
    }
  }

  const accounts: Account[] = convertAccounts(await denizBankApi.fetchAccounts(session), cards)
  const transactions: ExtendedTransaction[] = []

  // One request at a time: a connection was dropped when the activities of all accounts were requested at once.
  for (const account of accounts) {
    if (ZenMoney.isAccountSkipped(account.id)) {
      continue
    }

    const apiTransactions = await denizBankApi.fetchTransactions(session, account.id, fromDate, toDate)
    transactions.push(...convertTransactions(apiTransactions, account, apiTransaction => {
      // The records of the card that the description names: the one matched by date supplies the merchant name and
      // the invoice, and the names of all of them are read for an activity without a matched record.
      const cardLastFourDigits = apiTransaction.description?.match(/\*\*\*\*(\d{4})/)?.[1]
      const cardRecords = cardLastFourDigits == null
        ? []
        : cardTransactions.filter(t => t.cardLastFourDigits === cardLastFourDigits)
      return {
        matched: cardRecords.find(
          t => Math.abs(t.date.valueOf() - apiTransaction.date.valueOf()) < 3000
        ),
        names: cardRecords.map(t => t.description)
      }
    }))
  }

  return {
    accounts,
    // The two records of a transfer on two accounts of the result become one transfer between these accounts.
    transactions: groupTransfers(transactions)
  }
}
