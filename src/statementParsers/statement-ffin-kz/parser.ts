import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { AccountType } from '../../types/zenmoney'
import { parseBatch } from '../parseBatch'
import { matcher } from './recognition'
import { parseStatement } from './api'
import { convertStatements } from './statementMerge'
import { configureCashbacks, readCashbackSettings } from './cashback-api'
import { cashbackMonth } from './cashback-rates'
import { convertCashbacks } from './converters/cashbacks'

interface ParserOptions {
  requireAllFiles?: boolean
  allowCashbackSetup?: boolean
  shouldScrapeCashbacks?: boolean
  reconfigureCashbacks?: boolean
}

export function createParser (options: ParserOptions = {}): ParseStatements<typeof manifest> {
  return async ({ documents }) => {
    const result = await parseBatch(documents, ({ fileId, parsedContent: { text } }) => {
      if (!matcher.all.every(pattern => pattern.test(text))) return null
      return parseStatement(text, fileId)
    }, batches => convertStatements(batches.flat()))
    const { statementData, fileDecisions } = result
    if (options.shouldScrapeCashbacks === false || statementData == null ||
      !statementData.accounts.some(account => account.type === AccountType.ccard)) return result
    // The legacy scraper rejects a partially recognized selection before asking for a level.
    if (options.requireAllFiles === true && fileDecisions.some(file => file.status === 'notApplicable')) return result

    const month = cashbackMonth(new Date())
    const saved = options.reconfigureCashbacks === true ? null : readCashbackSettings(ZenMoney.getData('cashbackSettings'))
    if (saved?.month !== month && options.allowCashbackSetup !== true) return result
    const settings = saved?.month === month ? saved : await configureCashbacks(month)
    const cashbacks = convertCashbacks(statementData.accounts, settings)
    if (saved?.month !== month) {
      ZenMoney.setData('cashbackSettings', settings)
      await ZenMoney.saveData()
    }
    return cashbacks === undefined ? result : { fileDecisions, statementData: { ...statementData, cashbacks } }
  }
}
