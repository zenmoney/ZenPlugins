import { serializeManifest } from './manifest'

const manifest = { id: 'example', capabilities: { parseDocument: { mimeTypes: ['application/pdf'] } } }

// The host selects the execution environment from the generated descriptor.
test('[model] document parsers default to isolated and can select a runtime explicitly', () => {
  expect(serializeManifest(manifest).runtime).toBe('isolated')
  expect(serializeManifest({ ...manifest, runtime: 'isolated' }).runtime).toBe('isolated')
  expect(serializeManifest({ ...manifest, runtime: 'webview' }).runtime).toBe('webview')
  expect(() => serializeManifest({ ...manifest, runtime: 'browser' })).toThrow('Invalid document parser runtime')
})
