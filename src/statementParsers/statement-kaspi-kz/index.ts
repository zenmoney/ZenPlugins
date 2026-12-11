import { groupBy, toPairs, uniqBy } from 'lodash'
import type { ParseStatements, StatementFileDecision } from '..'
import type { manifest } from './ZenmoneyManifest'
import { TemporaryError } from '../../errors'
import type { Transaction } from '../../types/zenmoney'
import { convertPdfStatementAccount } from './converters/accounts'
import { convertPdfStatementTransaction } from './converters/transactions'
import type { ConvertedAccount } from './models'
import { parseSinglePdfString } from './parser'
import { isKaspiStatement } from './recognition'

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) => {
  const fileDecisions: StatementFileDecision[] = []
  const accounts: ConvertedAccount[] = []
  const transactions: Transaction[] = []
  const maxOccurrences = new Map<string, number>()

  for (const { fileId, blob, parsedContent } of documents) {
    if (!isKaspiStatement(parsedContent.text)) {
      fileDecisions.push({ fileId, status: 'notApplicable' })
      continue
    }
    if (blob.size >= 1000000) throw new TemporaryError('Максимальный размер файла - 1 мб')
    const statement = parseSinglePdfString(parsedContent.text, fileId)
    const account = convertPdfStatementAccount(statement.account)
    accounts.push(account)
    const occurrences = new Map<string, number>()
    for (const row of statement.transactions) {
      const converted = convertPdfStatementTransaction(row, account)
      if (converted === null) continue
      // Keep the largest observed count of an identical movement across overlapping files.
      const key = JSON.stringify([converted.transaction, row.description])
      const count = (occurrences.get(key) ?? 0) + 1
      occurrences.set(key, count)
      if (count > (maxOccurrences.get(key) ?? 0)) {
        maxOccurrences.set(key, count)
        transactions.push(converted.transaction)
      }
    }
    fileDecisions.push({ fileId, status: 'handled' })
  }
  if (accounts.length === 0) return { fileDecisions, statementData: null }

  const groupedTransactions = toPairs(groupBy(transactions, 'date'))
    .sort((a, b) => a[0] > b[0] ? -1 : 1)
  return {
    fileDecisions,
    statementData: {
      accounts: uniqBy(accounts.sort((a, b) => b.date.getTime() - a.date.getTime()).map(({ account }) => account), 'id'),
      transactions: groupedTransactions.flatMap(([, rows]) => rows.reverse())
    }
  }
}
