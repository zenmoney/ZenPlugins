import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { adjustTransactions } from '../../common/transactionGroupHandler'
import { TemporaryError } from '../../errors'
import { parseBatch } from '../parseBatch'
import { mergeStatements } from '../mergeStatements'
import { matcher } from './recognition'
import { convertStatement } from './converters'

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ blob, parsedContent: { text } }) => {
    if (!matcher.all.every(pattern => pattern.test(text))) return null
    if (blob.size >= 1000000) throw new TemporaryError('Максимальный размер файла - 1 мб')
    return convertStatement(text)
  }, statements => {
    const { accounts, transactions } = mergeStatements(statements)
    return { accounts, transactions: adjustTransactions({ transactions }) }
  })
