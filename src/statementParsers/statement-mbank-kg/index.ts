import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { TemporaryError } from '../../errors'
import { parseBatch } from '../parseBatch'
import { mergeStatements } from './converters'
import { looksLikeMBankStatement, parseStatementRows } from './parser'

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ blob, parsedContent: { sheets } }) => {
    const rows = sheets[0]?.rows
    if (rows == null || !looksLikeMBankStatement(rows)) return null
    if (blob.size >= 5000000) throw new TemporaryError('Максимальный размер файла — 5 МБ')
    return parseStatementRows(rows)
  }, mergeStatements)
