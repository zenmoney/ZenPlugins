import { TemporaryError } from '../../../errors'
import { parseStatements } from '..'

const STATEMENT = `IZVOD
Broj računa:  115000000000000000
Izvod po valuti:  RSD
Raspoloživa sredstva:  100,00
1 Uplata
Ref. [94000000000031]
09.09.2026 08.09.2026 0,00 100,00 100,00
Novo stanje
30.09.2026 30.09.2026 0,00 100,00 100,00
Datum izvoda: 30.09.2026
Yettel Bank ad Beograd`

function document (fileId: string, text: string, blob = new Blob(['%PDF'], { type: 'application/pdf' })): Parameters<typeof parseStatements>[0]['documents'][0] {
  return { fileId, blob, parsedContent: { documentParserId: 'pdf-text', text } }
}

describe('parseStatements', () => {
  it('imports every operation of the handled files and declines documents of other banks', async () => {
    const result = await parseStatements({ documents: [document('0', STATEMENT), document('1', 'IZVOD Some Other Bank')] })

    expect(result).toEqual({
      fileDecisions: [{ fileId: '0', status: 'handled' }, { fileId: '1', status: 'notApplicable' }],
      statementData: {
        accounts: [expect.objectContaining({ id: '115000000000000000-RSD', balance: 100 })],
        transactions: [expect.objectContaining({ date: new Date('2026-09-08T00:00:00') })]
      }
    })
  })

  it('merges a repeated file into the same operations', async () => {
    const result = await parseStatements({ documents: [document('0', STATEMENT), document('1', STATEMENT)] })

    expect(result.statementData?.transactions).toHaveLength(1)
  })

  it('returns no data when every file is declined', async () => {
    await expect(parseStatements({ documents: [document('0', 'IZVOD Some Other Bank')] })).resolves.toEqual({
      fileDecisions: [{ fileId: '0', status: 'notApplicable' }],
      statementData: null
    })
  })

  it('rejects a statement over the size limit', async () => {
    const large = new Blob([new Uint8Array(5 * 1000 * 1000)], { type: 'application/pdf' })

    await expect(parseStatements({ documents: [document('0', STATEMENT, large)] })).rejects.toBeInstanceOf(TemporaryError)
  })

  it('fails the whole batch when a recognized statement breaks the parser', async () => {
    const broken = STATEMENT.replace('1 Uplata', '7 Uplata')

    await expect(parseStatements({ documents: [document('0', STATEMENT), document('1', broken)] }))
      .rejects.toThrow('cannot parse Yettel Bank statement row 1')
  })
})
