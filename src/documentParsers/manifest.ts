import { check, keys, readDocumentParserId, readMimeType } from '../common/pluginManifest'
import type { DocumentParserRuntime, MimeType } from '.'

export function serializeManifest (source: unknown): { id: string, runtime: DocumentParserRuntime, capabilities: { parseDocument: { mimeTypes: MimeType[] } }, files: { js: string[] } } {
  keys(source, ['id', 'runtime', 'capabilities'], 'manifest')
  const id = readDocumentParserId(source.id)
  const runtime = source.runtime === undefined ? 'isolated' : source.runtime
  check(runtime === 'isolated' || runtime === 'webview', 'Invalid document parser runtime')
  keys(source.capabilities, ['parseDocument'], 'capabilities')
  const capability = source.capabilities.parseDocument
  keys(capability, ['mimeTypes'], 'parseDocument')
  check(Array.isArray(capability.mimeTypes) && capability.mimeTypes.length > 0, 'Expected supported MIME types')
  const mimeTypes = Array.from(capability.mimeTypes, readMimeType)
  check(new Set(mimeTypes).size === mimeTypes.length, 'Duplicate MIME type')
  return { id, runtime, capabilities: { parseDocument: { mimeTypes } }, files: { js: ['index.js'] } }
}
