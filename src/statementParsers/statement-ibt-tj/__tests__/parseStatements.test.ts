import * as fs from 'fs'
import * as path from 'path'
import { AccountType } from '../../../types/zenmoney'

jest.mock('../parser-pdf', () => ({
  parseStatement: jest.fn(jest.requireActual<typeof import('../parser-pdf')>('../parser-pdf').parseStatement)
}))
const parser = jest.requireMock<jest.Mocked<typeof import('../parser-pdf')>>('../parser-pdf')
const { parseStatements } = jest.requireActual<typeof import('..')>('..')

// Complete anonymized IBT24 statements of the same USD account. See parser/parseStatement.test.ts for provenance.
function statement (period: string): string {
  return fs.readFileSync(path.join(__dirname, `fixtures/statement-usd-${period}.txt`), 'utf8')
}

function document (fileId: string, text: string): Parameters<typeof parseStatements>[0]['documents'][number] {
  return {
    fileId,
    blob: new Blob([], { type: 'application/pdf' }),
    parsedContent: { documentParserId: 'pdf-text', text }
  }
}

const november = document('november', statement('2026-11'))
const overlapping = document('overlap', statement('2026-11-12'))
const august = document('august', statement('2026-08'))
const expectedAccount = {
  id: '20228840000000000001',
  type: AccountType.ccard,
  title: 'IBT USD',
  instrument: 'USD',
  syncIds: ['20228840000000000001', '4126***0000'],
  balance: 17570.44
}

describe('parseStatements', () => {
  it('declines unrelated files and merges the 90 shared operations across overlapping periods', async () => {
    const result = await parseStatements({ documents: [overlapping, document('other', 'Unrelated document\nPage 1'), november] })

    expect(result.fileDecisions).toEqual([
      { fileId: 'overlap', status: 'handled' },
      { fileId: 'other', status: 'notApplicable' },
      { fileId: 'november', status: 'handled' }
    ])
    // Two operations processed on 03.11.2026 are present only in the earlier statement.
    expect(result.statementData?.accounts).toEqual([expectedAccount])
    expect(result.statementData?.transactions).toHaveLength(92)
    expect(new Set(result.statementData?.transactions.map(transaction => transaction.movements[0].id)).size).toBe(92)
  })

  it('returns no financial data if all documents are unrelated', async () => {
    await expect(parseStatements({ documents: [document('other', 'Unrelated document\nPage 1')] })).resolves.toEqual({
      fileDecisions: [{ fileId: 'other', status: 'notApplicable' }],
      statementData: null
    })
  })

  it('uses the latest closing balance and keeps chronological order in either file order', async () => {
    const { statementData } = await parseStatements({ documents: [november, august] })
    const reversed = await parseStatements({ documents: [august, november] })

    expect(reversed.statementData).toEqual(statementData)
    expect(statementData?.accounts).toEqual([expectedAccount])
    expect(statementData?.transactions).toHaveLength(92 + 54)
    expect(statementData?.transactions[0].date).toEqual(new Date(2026, 6, 31, 1, 36, 7))
    expect(statementData?.transactions[145].date).toEqual(new Date(2026, 11, 1, 20, 55, 14))
  })

  it('imports all six statements and excludes the 14 confirmed exchange copies', async () => {
    const { statementData, fileDecisions } = await parseStatements({
      documents: [
        november, document('nine-month', statement('2025-07-2026-03')), document('june', statement('2026-06')),
        document('july', statement('2026-07')), august, overlapping
      ]
    })

    expect(fileDecisions.map(decision => decision.status)).toEqual(Array(6).fill('handled'))
    expect(statementData?.accounts).toEqual([expectedAccount])
    expect(statementData?.transactions).toHaveLength(638 + 67 + 69 + 54 + 92)
    expect(statementData?.transactions[0].date).toEqual(new Date(2025, 6, 1, 8, 0, 14))
  })

  // A failure in a recognized document must reject the entire batch, including previously parsed files.
  it('[model] propagates a parser failure from a later recognized document', async () => {
    const failure = new Error('Statement parser failure')
    const actual = jest.requireActual<typeof import('../parser-pdf')>('../parser-pdf')
    parser.parseStatement.mockImplementationOnce(actual.parseStatement)
      .mockImplementationOnce(() => { throw failure })
    await expect(parseStatements({ documents: [november, august] })).rejects.toBe(failure)
  })
})
