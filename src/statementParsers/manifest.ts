import { check, hasStatementParserPrefix, keys, readCountryCodes, readDocumentParserId, readMimeType, readPluginId, serializeMatcher } from '../common/pluginManifest'
import type { SerializedMatcher } from '../types/receiptFetcher'
import type { StatementParserManifest } from '.'

export function serializeManifest (source: unknown): StatementParserManifest<SerializedMatcher> & { files: { js: string[] } } {
  keys(source, ['id', 'institutionId', 'countryCodes', 'capabilities'], 'manifest')
  const id = readPluginId(source.id)
  check(hasStatementParserPrefix(id), 'Statement parser id must start with statement-')
  const { institutionId } = source
  check(typeof institutionId === 'string' && /^[1-9]\d*$/.test(institutionId), 'Expected institutionId to be a positive integer string')
  const countryCodes = readCountryCodes(source.countryCodes)
  keys(source.capabilities, ['parseStatements'], 'capabilities')
  const capability = source.capabilities.parseStatements
  keys(capability, ['mimeTypes', 'matcher'], 'parseStatements')
  const formats = capability.mimeTypes
  check(formats !== null && typeof formats === 'object' && !Array.isArray(formats) && Object.keys(formats).length > 0, 'Expected a MIME map')
  const mimeTypes = Object.fromEntries(Object.entries(formats).map(([mime, ids]: [string, unknown]) => {
    check(Array.isArray(ids), 'Expected a document parser list')
    const parsers = Array.from(ids, readDocumentParserId)
    check(new Set(parsers).size === parsers.length, 'Duplicate document parser')
    return [readMimeType(mime), parsers]
  }))
  const match = Object.prototype.hasOwnProperty.call(capability, 'matcher')
    ? { matcher: capability.matcher === null ? null : serializeMatcher(capability.matcher) }
    : {}
  return { id, institutionId, countryCodes, capabilities: { parseStatements: { mimeTypes, ...match } }, files: { js: ['index.js'] } }
}
