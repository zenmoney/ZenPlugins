const { convertManifestXmlToJs, prepareScrapeManifest, resolveEntryFile } = require('./utils')
const fs = require('fs')
const path = require('path')
const { inspect } = require('util')
const ts = require('typescript')

const repositoryUri = 'https://github.com/zenmoney/ZenPlugins/blob/master'

function generateScrapeLoader (index, { id, company, subscriptionRequired, codeRequired, api }) {
  return `require("polyfills");
require("injectErrorsGlobally");
ZenMoney.manifest = ${JSON.stringify({
  id,
  api: api || 'private',
  company,
  isSubscriptionRequired: subscriptionRequired === 'true',
  isUserInputRequiredOnEveryRun: codeRequired === 'true'
})};

var result = require(${JSON.stringify(index)});

var exportsThatMakeNoDifference = Object.keys(result).filter(function (key) {
    return key !== "scrape" && key !== "makeTransfer";
});
if (exportsThatMakeNoDifference.length > 0) {
    console.error(exportsThatMakeNoDifference + " members exported by index.js are not handled by ZenMoney, thus looking like a developer mistake (exports are useless and make no effect). It is recommended to stop exporting them.  See: ${repositoryUri}");
}

if (result.scrape && result.main || !result.scrape && !result.main) {
    throw new Error("Either scrape() or main() should be exported from index.js (not both). See: ${repositoryUri}");
}

if (result.scrape) {
    var createScrapeMain = require("adapters").createScrapeMain;
    result.main = createScrapeMain(result.scrape);
    result = {
        main: result.main,
        makeTransfer: result.makeTransfer,
        scrape: undefined
    };
}

for (var key in result) {
    if (result.hasOwnProperty(key)) {
        global[key] = result[key];
    }
}

module.exports = result;
`
}

function check (condition, message) {
  if (!condition) throw new Error(message)
}

function merchantFormatError (value) {
  if (!value.length) return 'expected a non-empty string'
  if (value.startsWith(' ') || value.endsWith(' ')) return 'remove leading or trailing spaces'
  if (/[^\S ]| {2}/.test(value)) return 'separate fields with one ASCII space or join them directly'

  const kinds = new Set()
  let consumed = 0
  let joined = false
  let hasRange = false
  for (const [token, field, min, max] of value.matchAll(/ ?(m|c(?:\{([0-9]+),([0-9]+)\})?|CCC?)/gy)) {
    const kind = field[0]
    if (kinds.has(kind)) return `duplicate field ${kind === 'C' ? 'CC or CCC' : kind}`
    kinds.add(kind)
    if (consumed > 0 && !token.startsWith(' ')) joined = true
    if (min != null) {
      const minimum = Number(min)
      const maximum = Number(max)
      if (minimum < 3 || minimum > maximum || maximum > 30) return 'city width must satisfy 3 <= min <= max <= 30'
      hasRange = true
    }
    consumed += token.length
  }
  if (consumed !== value.length) {
    if (value[consumed] === '{') return 'use c{min,max} with ASCII digits for the city width'
    return `unexpected text at position ${consumed + 1}; expected m, c, c{min,max}, CC or CCC`
  }
  if (!kinds.has('m')) return 'missing merchant field m'
  if (!kinds.has('c')) return 'missing city field c or c{min,max}'
  if (joined && !hasRange) return 'joined fields require an explicit city width like c{3,13}, or separate all fields with spaces'
  return null
}

function validateMerchantFormats (pluginName, xml, merchantFormats) {
  const file = `${pluginName}/merchantFormats.ts`
  check(xml != null, `${file} is only supported for bank plugins with an XML manifest, not modules`)
  check(pluginName !== 'bootloader', `${file} is not allowed for bootloader`)
  const errors = []
  const text = convertManifestXmlToJs(xml).company?.trim()
  const company = Number(text)
  if (!text) {
    errors.push(`${file} requires a non-empty <company> directly under <provider> in ZenmoneyManifest.xml`)
  } else if (!Number.isInteger(company) || String(company) !== text || company < -2147483648 || company > 2147483647) {
    errors.push(`${file}: invalid <company> ${JSON.stringify(text)} in ZenmoneyManifest.xml; expected a decimal integer from -2147483648 to 2147483647 without leading zeros, + or -0`)
  }

  const result = []
  if (!Array.isArray(merchantFormats)) {
    errors.push(`${file} must export a merchantFormats array`)
  } else if (!merchantFormats.length) {
    errors.push(`${file}: merchantFormats must be a non-empty array`)
  } else {
    const firstIndex = new Map()
    for (let index = 0; index < merchantFormats.length; index++) {
      const value = merchantFormats[index]
      if (!Object.hasOwn(merchantFormats, index)) {
        errors.push(`${file}: merchantFormats[${index}]: missing entry in sparse array`)
      } else if (typeof value !== 'string') {
        errors.push(`${file}: merchantFormats[${index}] = ${inspect(value)}: expected a non-empty string, got ${value === null ? 'null' : typeof value}`)
      } else {
        const first = firstIndex.get(value)
        const error = first == null ? merchantFormatError(value) : `duplicate of merchantFormats[${first}]`
        if (error) errors.push(`${file}: merchantFormats[${index}] = ${JSON.stringify(value)}: ${error}`)
        if (first == null) firstIndex.set(value, index)
        result.push(value)
      }
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
  return result
}

function operationExports (file) {
  // Resolve the module's public values without executing provider code at build time.
  const program = ts.createProgram([file], {
    allowJs: true,
    noEmit: true,
    strict: true,
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    types: []
  })
  check(program.getSyntacticDiagnostics().length === 0, `Invalid syntax in ${file}`)
  const ast = program.getSourceFile(file)
  const checker = program.getTypeChecker()
  const module = checker.getSymbolAtLocation(ast)
  check(module, 'Missing operation exports')
  const result = []
  for (const exported of checker.getExportsOfModule(module)) {
    if (exported.declarations?.every(ts.isTypeOnlyImportOrExportDeclaration)) continue
    const value = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported
    if (!(value.flags & ts.SymbolFlags.Value)) continue
    check(checker.getTypeOfSymbolAtLocation(value, ast).getCallSignatures().length > 0, 'Exported operations must be functions')
    result.push(exported.name)
  }
  check(result.length > 0, 'Missing operation exports')
  return result.sort()
}

function readPluginModule (directory, exported, serializeManifest, scrapeRoot) {
  resolveEntryFile(directory, 'ZenmoneyManifest')
  check(Object.keys(exported).length === 1 && Object.hasOwn(exported, 'manifest'), 'Metadata module must export only manifest')
  const descriptor = serializeManifest(exported.manifest)
  check(descriptor.id === path.basename(directory), 'Plugin id does not match source directory')
  const index = resolveEntryFile(directory, 'index')
  check(JSON.stringify(operationExports(index)) === JSON.stringify(Object.keys(descriptor.capabilities).sort()), 'Capabilities and exported operations differ')
  if (scrapeRoot && fs.existsSync(scrapeRoot)) {
    for (const bank of fs.readdirSync(scrapeRoot)) {
      const xml = path.join(scrapeRoot, bank, 'ZenmoneyManifest.xml')
      if (!fs.existsSync(xml)) continue
      const manifest = convertManifestXmlToJs(fs.readFileSync(xml, 'utf8'))
      check(bank !== descriptor.id && manifest.id?.trim() !== descriptor.id, 'Canonical plugin id collides with a bank')
    }
  }
  return { index, descriptor }
}

function checkTypes (directory, root, family, descriptor, outputDeclarations = []) {
  const files = ts.sys.readDirectory(directory, ['.ts'], ['**/__tests__/**'])
  if (files.length === 0) return
  const configFile = path.join(root, 'tsconfig.json')
  const config = ts.readConfigFile(configFile, ts.sys.readFile)
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'))
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const options = {
    ...parsed.options,
    noEmit: true,
    typeRoots: [path.join(root, 'node_modules/@types')]
  }
  const host = ts.createCompilerHost(options)
  const roots = [...files, ...outputDeclarations, ...['index.d.ts', 'imports.d.ts'].map(file => path.join(root, 'src/types', file))]
  if (family === 'statementParsers' || family === 'documentParsers') {
    const statement = family === 'statementParsers'
    const contract = statement
      ? "import type { ParseStatements } from '..'; import type { manifest } from './ZenmoneyManifest'; const operation: ParseStatements<typeof manifest> = plugin.parseStatements"
      : `import type { ParseDocument, DocumentParserOutput } from '..'; const operation: ParseDocument<DocumentParserOutput<${JSON.stringify(descriptor.id)}>> = plugin.parseDocument`
    const filename = path.join(directory, '__check_plugin_contract__.ts')
    const readFile = host.readFile.bind(host)
    host.readFile = file => path.resolve(file) === filename ? `import * as plugin from './index'; ${contract}` : readFile(file)
    roots.push(filename)
  }
  const program = ts.createProgram(roots, options, host)
  const errors = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)].filter(error => error.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw new Error(ts.formatDiagnostics(errors, { getCurrentDirectory: () => root, getCanonicalFileName: file => file, getNewLine: () => '\n' }))
}

function generatePluginLoader (index, descriptor) {
  return `require("polyfills");
require("injectErrorsGlobally");
const wrapPluginOperation = require("adapters").wrapPluginOperation;
ZenMoney.manifest = ${JSON.stringify(descriptor)};
const operations = require(${JSON.stringify(index)});
const result = {};
for (const name of ${JSON.stringify(Object.keys(descriptor.capabilities))}) {
  if (typeof operations[name] !== 'function') throw new Error('Missing declared plugin operation');
  // Keep the public operation name in logs when its implementation is aliased or minified.
  result[name] = wrapPluginOperation(operations[name], { name });
  global[name] = result[name];
}
module.exports = result;
`
}

module.exports = async function (source) {
  const { emitManifest = false, manifestParser, family } = this.getOptions()
  const directory = path.dirname(this.resourcePath)
  this.addContextDependency(directory)
  // Import author metadata at build time, bypassing this runtime loader.
  const loadMetadata = file => this.importModule(`!!${require.resolve('esbuild-loader')}?target=es2020!${file}`)
  const formatsFile = path.join(directory, 'merchantFormats.ts')
  const hasFormats = fs.lstatSync(formatsFile, { throwIfNoEntry: false }) !== undefined
  if (path.extname(this.resourcePath) !== '.xml') {
    if (hasFormats) validateMerchantFormats(path.basename(directory), null)
    check(typeof manifestParser === 'string', 'Missing module manifest parser')
    const { serializeManifest } = await loadMetadata(manifestParser)
    // Recheck operation exports and types when plugin sources change.
    this.cacheable(false)
    const root = path.resolve(__dirname, '..')
    const exported = await loadMetadata(this.resourcePath)
    const { index, descriptor } = readPluginModule(directory, exported, serializeManifest, path.join(root, 'src/plugins'))
    const outputs = []
    if (family === 'statementParsers') {
      const { serializeManifest: documentManifest } = await loadMetadata(path.join(root, 'src/documentParsers/manifest.ts'))
      const formats = descriptor.capabilities.parseStatements.mimeTypes
      for (const id of new Set(Object.values(formats).flat())) {
        const documentDirectory = path.join(root, 'src/documentParsers', id)
        const dependency = resolveEntryFile(documentDirectory, 'ZenmoneyManifest')
        this.addDependency(dependency)
        const { manifest } = await loadMetadata(dependency)
        const document = documentManifest(manifest)
        check(document.id === id, 'Document parser id does not match directory')
        for (const [mime, ids] of Object.entries(formats)) {
          check(!ids.includes(id) || document.capabilities.parseDocument.mimeTypes.includes(mime), `${id} does not support ${mime}`)
        }
        const output = path.join(documentDirectory, 'output.d.ts')
        if (fs.existsSync(output)) {
          this.addDependency(output)
          outputs.push(output)
        } else this.addMissingDependency(output)
      }
    }
    checkTypes(directory, root, family, descriptor, outputs)
    if (emitManifest) this.emitFile('ZenmoneyManifest.json', JSON.stringify(descriptor, null, 2) + '\n')
    return generatePluginLoader(index, descriptor)
  }
  this.cacheable && this.cacheable()
  const { index, manifest, xml } = prepareScrapeManifest(source, directory)
  if (hasFormats) this.addDependency(formatsFile)
  else this.addMissingDependency(formatsFile)
  const preferences = path.join(directory, 'preferences.xml')
  if (manifest.preferences) this.addDependency(preferences)
  else this.addMissingDependency(preferences)
  if (emitManifest) {
    this.emitFile('ZenmoneyManifest.xml', xml)
    if (manifest.preferences) this.emitFile(manifest.preferences, fs.readFileSync(preferences))
    if (hasFormats) {
      const { merchantFormats } = await loadMetadata(formatsFile)
      const formats = validateMerchantFormats(path.basename(directory), xml, merchantFormats)
      this.emitFile('merchantFormats.json', JSON.stringify(formats) + '\n')
    }
  }
  return generateScrapeLoader(index, manifest)
}

module.exports.readPluginModule = readPluginModule
module.exports.validateMerchantFormats = validateMerchantFormats
