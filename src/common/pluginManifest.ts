import isRegExp from 'lodash/isRegExp.js'
import type { SerializedMatcher } from '../types/receiptFetcher'

const countries = new Set(('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' '))

export function check (condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export function keys (value: unknown, allowed: string[], description: string): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value) && !isRegExp(value), `Invalid ${description}`)
  check(Object.keys(value).every(key => allowed.includes(key)), `Unknown ${description} property`)
}

export function serializeMatcher (matcher: unknown): SerializedMatcher {
  let nodes = 0
  function visit (value: unknown, depth: number): SerializedMatcher {
    check(depth < 32, 'Matcher is too deep')
    check(++nodes <= 256, 'Matcher has too many nodes')
    if (typeof value === 'string') {
      check(value.length > 0, 'Empty matcher string')
      return value
    }
    if (isRegExp(value)) {
      check(/^[imsu]*$/.test(value.flags), 'Unsupported matcher regex flags')
      return { regex: { source: value.source, flags: value.flags } }
    }
    keys(value, ['all', 'any', 'not'], 'matcher')
    const names = Object.keys(value)
    check(names.length === 1, 'Matcher must have exactly one operator')
    const name = names[0]
    if (name === 'not') return { not: visit(value.not, depth + 1) }
    const children = value[name]
    check(Array.isArray(children) && children.length > 0, 'Matcher lists must not be empty')
    const serialized = Array.from(children, item => visit(item, depth + 1))
    return name === 'all' ? { all: serialized } : { any: serialized }
  }
  return visit(matcher, 0)
}

export function readCountryCodes (value: unknown): string[] {
  check(Array.isArray(value), 'Invalid countryCodes')
  const countryCodes = Array.from(value, (code: unknown) => {
    check(typeof code === 'string' && countries.has(code), 'Invalid countryCodes')
    return code
  })
  check(new Set(countryCodes).size === countryCodes.length, 'Invalid countryCodes')
  return countryCodes
}

export function readPluginId (value: unknown): string {
  check(typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value), 'Invalid plugin id')
  return value
}

export function hasStatementParserPrefix (id: string): id is `statement-${string}` {
  return id.startsWith('statement-')
}

export function readDocumentParserId (value: unknown): string {
  const id = readPluginId(value)
  check(!hasStatementParserPrefix(id), 'The statement- prefix is reserved for statement parsers')
  return id
}

export function readMimeType (value: unknown): `${string}/${string}` {
  check(typeof value === 'string' && /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(value), 'Invalid concrete MIME type')
  return value as `${string}/${string}`
}
