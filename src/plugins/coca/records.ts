// Only validation errors raised for a single record are recoverable.
// Messages contain fixed reasons or schema paths, never provider values.
export class UnsupportedRecord extends Error {}

export function readRecord<T> (kind: string, read: () => T): T | undefined {
  try {
    return read()
  } catch (error) {
    if (!(error instanceof UnsupportedRecord)) throw error
    console.warn(`COCA skipped ${kind}`, error.message)
    return undefined
  }
}
