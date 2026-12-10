import type { ReceiptFetcherDescriptor } from '../../types/receiptFetcher'
import { check, hasStatementParserPrefix, keys, readCountryCodes, serializeMatcher } from '../pluginManifest'

const receiptOperations = ['fetchReceipt', 'parseReceiptCode'] as const

// Validate receipt metadata before producing portable artifact metadata.
export function serializeManifest (manifest: unknown): ReceiptFetcherDescriptor {
  keys(manifest, ['id', 'countryCodes', 'capabilities'], 'manifest')
  check(typeof manifest.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/.test(manifest.id), 'Invalid source plugin id')
  check(!hasStatementParserPrefix(manifest.id), 'The statement- prefix is reserved for statement parsers')
  const countryCodes = readCountryCodes(manifest.countryCodes)
  keys(manifest.capabilities, [...receiptOperations], 'capabilities')
  check(Object.keys(manifest.capabilities).length > 0, 'At least one capability is required')
  const capabilities: ReceiptFetcherDescriptor['capabilities'] = {}
  for (const name of receiptOperations) {
    if (!Object.prototype.hasOwnProperty.call(manifest.capabilities, name)) continue
    const capability = manifest.capabilities[name]
    keys(capability, ['matcher'], 'capability')
    capabilities[name] = Object.prototype.hasOwnProperty.call(capability, 'matcher')
      ? { matcher: capability.matcher === null ? null : serializeMatcher(capability.matcher) }
      : {}
  }
  return {
    id: manifest.id,
    countryCodes,
    capabilities,
    files: { js: ['index.js'] }
  }
}
