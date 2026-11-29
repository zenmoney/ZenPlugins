import { ScrapeFunc, AccountType } from '../../types/zenmoney'
import { Auth, Preferences } from './models'
import { parsePdfStatements } from './api'
import { convertPdfStatementTransaction } from './converters/transactions'
import { groupBy, partition, toPairs } from 'lodash'
import { generateRandomString } from '../../common/utils'
import { getOwnAccountTransferRate, mergeOwnAccountTransfers, mergeCounterparts, mergeSinglesIntoSelfTransfers, dropPlaceholderTransfers } from './transferCleanup'
import { mergeStatementAccounts, mergeStatementTransactions } from './statementMerge'
import { cashbackMonth, configureCashbacks, readCashbackSettings } from './cashback-api'
import { convertCashbacks } from './converters/cashbacks'

export const scrape: ScrapeFunc<Preferences> = async ({ preferences, isInBackground }) => {
  ZenMoney.locale = 'ru'
  let auth = ZenMoney.getData('auth') as Auth | undefined
  if ((auth == null) || auth.deviceId === '') {
    auth = {
      deviceId: generateRandomString(16, '0123456789abcdef')
    }
  }
  ZenMoney.setData('auth', auth)
  ZenMoney.saveData()
  const statements = await parsePdfStatements() ?? []
  const accounts = mergeStatementAccounts(statements)
  const entries = mergeStatementTransactions(statements.map(({ account, transactions }) => transactions.flatMap(source => {
    const converted = convertPdfStatementTransaction(source, account, accounts)
    return converted === null
      ? []
      : [{
          rowFingerprint: source.originString,
          ownTransferRate: getOwnAccountTransferRate(source.description),
          transaction: converted.transaction
        }]
  })))
  const [ownTransfers, otherEntries] = partition(entries, entry => entry.ownTransferRate !== undefined)
  const otherTransactions = otherEntries.map(({ transaction }) => transaction)
  const groupedTransactions = toPairs(groupBy(otherTransactions, 'date'))
    .sort((a, b) => a[0] > b[0] ? -1 : 1)
  const sortedTransactions = []
  for (const pair of groupedTransactions) {
    sortedTransactions.push(...pair[1].reverse())
  }

  const mergedTransfers = mergeCounterparts(sortedTransactions)
  const mergedWithSingles = mergeSinglesIntoSelfTransfers(mergedTransfers)
  const withoutPlaceholders = dropPlaceholderTransfers(mergedWithSingles)
  const transactions = [...withoutPlaceholders, ...mergeOwnAccountTransfers(ownTransfers, accounts)]
    .sort((left, right) => right.date.getTime() - left.date.getTime())

  let cashbacks
  if (preferences.shouldScrapeCashbacks !== false && accounts.some(account => account.type === AccountType.ccard)) {
    const month = cashbackMonth(new Date())
    const saved = preferences.reconfigureCashbacks === true ? null : readCashbackSettings(ZenMoney.getData('cashbackSettings'))
    const settings = saved?.month === month
      ? saved
      : await configureCashbacks(month, isInBackground)
    cashbacks = convertCashbacks(accounts, settings)
    ZenMoney.setData('cashbackSettings', settings)
    ZenMoney.saveData()
  }
  return {
    accounts,
    transactions,
    ...(cashbacks === undefined ? {} : { cashbacks })
  }
}
