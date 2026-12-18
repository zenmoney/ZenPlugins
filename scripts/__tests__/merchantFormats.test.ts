import fs from 'fs'
import os from 'os'
import path from 'path'

interface Plugin {
  family: string
  name: string
  directory: string
}

const { discoverPlugins } = jest.requireActual<{
  discoverPlugins: (root?: string) => Plugin[]
}>('../pathResolvers')
const { prepareScrapeManifest } = jest.requireActual<{
  prepareScrapeManifest: (source: string, directory: string) => { xml: string }
}>('../utils')
const { validateMerchantFormats } = jest.requireActual<{
  validateMerchantFormats: (pluginName: string, xml: string | null, merchantFormats: unknown) => string[]
}>('../plugin-manifest-loader')

function profileErrors (plugins: Plugin[]): string[] {
  const errors: string[] = []
  for (const { family, name, directory } of plugins) {
    const file = path.join(directory, 'merchantFormats.ts')
    try {
      if (fs.lstatSync(file, { throwIfNoEntry: false }) == null) continue
      const xml = family === 'plugins'
        ? prepareScrapeManifest(fs.readFileSync(path.join(directory, 'ZenmoneyManifest.xml'), 'utf8'), directory).xml
        : null
      const { merchantFormats } = jest.requireActual<{ merchantFormats?: unknown }>(file)
      validateMerchantFormats(name, xml, merchantFormats)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const location = `${name}/merchantFormats.ts`
      errors.push(message.startsWith(location) ? message : `${location}: ${message}`)
    }
  }
  return errors
}

test('all declared merchant formats are valid bank profiles', () => {
  const errors = profileErrors(discoverPlugins())
  if (errors.length > 0) throw new Error(`Invalid merchant format profiles:\n${errors.join('\n')}`)
})

const bank = '<provider><company>42</company></provider>'

// The PR check must report every bad profile even if another file fails to load.
test('[model] discovery reports broken links, invalid formats and misplaced profiles together', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'merchant-formats-'))
  try {
    for (const [family, name, extension] of [
      ['plugins', 'broken', 'xml'], ['plugins', 'invalid', 'xml'], ['plugins', 'valid', 'xml'],
      ['receiptFetchers', 'receipt-ru', 'js'], ['statementParsers', 'statement-bank', 'ts'], ['documentParsers', 'document', 'ts']
    ]) {
      const directory = path.join(root, 'src', family, name)
      fs.mkdirSync(directory, { recursive: true })
      if (extension === 'xml') {
        const xml = name === 'invalid' ? '<provider><company>42abc</company></provider>' : bank
        fs.writeFileSync(path.join(directory, 'ZenmoneyManifest.xml'), xml)
        fs.writeFileSync(path.join(directory, 'index.js'), 'export function main () {}')
      } else {
        fs.writeFileSync(path.join(directory, `ZenmoneyManifest.${extension}`), 'export const manifest = {}')
      }
      const file = path.join(directory, 'merchantFormats.ts')
      if (name === 'broken') fs.symlinkSync('missing.ts', file)
      else fs.writeFileSync(file, `export const merchantFormats: string[] = ['${name === 'invalid' ? 'mc{2,30}' : 'mc'}']`)
    }
    const errors = profileErrors(discoverPlugins(root))
    expect(errors).toHaveLength(5)
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringContaining('broken/merchantFormats.ts:'),
      expect.stringContaining('invalid/merchantFormats.ts: invalid <company> "42abc"'),
      expect.stringContaining('receipt-ru/merchantFormats.ts is only supported for bank plugins'),
      expect.stringContaining('statement-bank/merchantFormats.ts is only supported for bank plugins'),
      expect.stringContaining('document/merchantFormats.ts is only supported for bank plugins')
    ]))
    expect(errors).toContainEqual(expect.stringContaining('invalid/merchantFormats.ts: merchantFormats[0] = "mc{2,30}": city width'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

// Only a direct, canonical bank ID can bind an ordered profile to a plugin.
describe('[model] merchant format ownership', () => {
  test.each([
    '0', '-2147483648', '2147483647', '\n  -42  '
  ])('accepts company %j', company => {
    expect(validateMerchantFormats('bank', `<provider><company>${company}</company></provider>`, ['m c'])).toEqual(['m c'])
  })

  test('returns a plain array of validated strings without preserving custom toJSON', () => {
    const input = Object.assign(['m c'], { toJSON: () => [] })
    const validated = validateMerchantFormats('bank', bank, input)
    expect(JSON.stringify(validated)).toBe('["m c"]')
  })

  test.each([
    '<provider/>', '<provider><company> </company></provider>', '<other><company>42</company></other>',
    '<provider><!-- <company>42</company> --></provider>'
  ])('rejects a missing or empty provider company in %s', xml => {
    expect(() => validateMerchantFormats('bank', xml, ['m c'])).toThrow('bank/merchantFormats.ts requires a non-empty <company> directly under <provider>')
  })

  test.each(['-2147483649', '2147483648', '01', '-01', '+1', '-0', '1.0', '1e2', '0x10', '42abc', '４２'])(
    'rejects invalid company %s', company => {
      const xml = `<provider><company>${company}</company></provider>`
      expect(() => validateMerchantFormats('bank', xml, ['m c'])).toThrow(`bank/merchantFormats.ts: invalid <company> "${company}"`)
    })

  test('rejects bootloader even with a bank company', () => {
    expect(() => validateMerchantFormats('bootloader', bank, ['m c'])).toThrow('bootloader/merchantFormats.ts is not allowed for bootloader')
  })

  test('rejects module manifests', () => {
    expect(() => validateMerchantFormats('module', null, ['m c'])).toThrow('module/merchantFormats.ts is only supported for bank plugins with an XML manifest, not modules')
  })
})

// Validation preserves precedence and never repairs whitespace or guesses a city width.
describe('[model] merchant format grammar', () => {
  // Validation must not insert a city width or fill in an omitted minimum.
  test('preserves joined and spaced fields, optional country codes and inclusive ASCII widths', () => {
    const formats = Object.freeze([
      'm c', 'c m', 'm CC c', 'c CCC m',
      'mc', 'cm', 'cmCC', 'mcCC', 'mc CCC', 'CCmc', 'mCCc', 'cCCm', 'm cCC', 'CCm c', 'c mCC', 'c mCCC',
      'c{,3}mCC', 'c{,13}mCC', 'm c{,30} CCC', 'CCC c{,013}m',
      'c{3,3}mCC', 'CCm c{3,30}', 'm c{30,30} CCC', 'CCC c{03,013}m'
    ])
    expect(validateMerchantFormats('bank', bank, formats)).toEqual(formats)
  })

  test.each([
    { value: undefined, reason: 'merchantFormats' },
    { value: 'm c', reason: 'merchantFormats' },
    { value: [], reason: 'non-empty array' },
    { value: ['m c', null], reason: 'merchantFormats[1]' },
    { value: [42], reason: 'merchantFormats[0]' },
    { value: [''], reason: 'merchantFormats[0]' },
    { value: ['m c', 'c m', 'm c', 'm c'], reason: 'merchantFormats[3]' }
  ])('rejects invalid profile $value', ({ value, reason }) => {
    expect(() => validateMerchantFormats('bank', bank, value)).toThrow(reason)
  })

  // Each malformed entry must be identifiable even after a missing array element.
  test('reports holes and key diagnostic clues with entry indices', () => {
    const formats = ['c m']
    formats[2] = 'mc{3}'
    formats[3] = 'c m'
    formats[4] = 'mc{2,30}'
    let caught: unknown
    try {
      validateMerchantFormats('bank', bank, formats)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    const message = (caught as Error).message
    expect(message).toMatch(/merchantFormats\[1\]/)
    expect(message).toMatch(/merchantFormats\[2\].*ASCII digits/)
    expect(message).toMatch(/merchantFormats\[3\].*merchantFormats\[0\]/)
    expect(message).toMatch(/merchantFormats\[4\].*3 <= min <= max <= 30/)
  })

  // Reject the entire format rather than silently repairing syntax, separators or widths.
  test.each([
    'm c{2,30}', 'c{3,31}m', 'mc{5,4}',
    'mc{,0}', 'mc{,2}', 'mc{,31}', 'mc{,}', 'mc{, 13}', 'mc{ ,13}', 'mc{,١٣}', 'mc{13,}',
    'mc{３,13}', 'mc{3,١٣}', 'm c{13}', 'm c{3, 13}',
    ' m c', 'm c ', 'm  c', 'm\tc', 'm\u00a0c', 'm c\n',
    'm-cc', 'm c CC!', 'm c C', 'm c CCCC',
    'm m c', 'm c c{3,13}', 'm CC c CCC', 'c CC', 'm'
  ])('rejects invalid format %j with entry location', format => {
    expect(() => validateMerchantFormats('bank', bank, ['c m', format])).toThrow(
      `bank/merchantFormats.ts: merchantFormats[1] = ${JSON.stringify(format)}:`
    )
  })
})
