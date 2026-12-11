import { serializeManifest } from './manifest'

const manifest = { id: 'statement-example', countryCodes: [], capabilities: { parseStatements: { mimeTypes: { 'application/pdf': [] } } } }

// Plugin IDs and document parser references must resolve to their own families.
test('[model] statement IDs require the prefix and document references cannot use it', () => {
  expect(() => serializeManifest({ ...manifest, id: 'example', institutionId: '42' })).toThrow('statement-')
  expect(() => serializeManifest({
    ...manifest,
    institutionId: '42',
    capabilities: { parseStatements: { mimeTypes: { 'application/pdf': ['statement-example'] } } }
  })).toThrow('reserved')
})

// Preserve the scrape manifest's company ID as text throughout serialization.
test('[model] statement descriptors require a positive integer string as the institution ID', () => {
  expect(serializeManifest({ ...manifest, institutionId: '42' }).institutionId).toBe('42')
  expect(() => serializeManifest(manifest)).toThrow('institutionId')
  expect(() => serializeManifest({ ...manifest, institutionId: 42 })).toThrow('institutionId')
  expect(() => serializeManifest({ ...manifest, institutionId: '0' })).toThrow('institutionId')
  expect(() => serializeManifest({ ...manifest, institutionId: '4.2' })).toThrow('institutionId')
})
