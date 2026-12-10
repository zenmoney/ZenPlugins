import isRegExp from 'lodash/isRegExp.js'

export function check (condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export function keys (value: unknown, allowed: string[], description: string): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value) && !isRegExp(value), `Invalid ${description}`)
  check(Object.keys(value).every(key => allowed.includes(key)), `Unknown ${description} property`)
}

export function readPluginId (value: unknown): string {
  check(typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value), 'Invalid plugin id')
  return value
}

export function readMimeType (value: unknown): `${string}/${string}` {
  check(typeof value === 'string' && /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(value), 'Invalid concrete MIME type')
  return value as `${string}/${string}`
}
