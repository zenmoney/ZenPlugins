import { readRecord, UnsupportedRecord } from '../records'

// A record-level failure must not discard adjacent wallet balances or mask unrelated failures.
it('[model] skips only the unsupported holding and logs a sanitized reason', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const balances = [50, null, 50].map(value => readRecord('balance', () => {
      if (value == null) throw new UnsupportedRecord('Missing USD valuation')
      return value
    }))
    expect(balances).toEqual([50, undefined, 50])
    const failure = new Error('Unexpected error')
    expect(() => readRecord('balance', () => { throw failure })).toThrow(failure)
    expect(warn.mock.calls).toEqual([['COCA skipped balance', 'Missing USD valuation']])
  } finally {
    warn.mockRestore()
  }
})
