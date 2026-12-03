import { TemporaryError } from '../../../../errors'
import { parseStatementsFromFiles } from '../../api'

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

function pdf (): Blob {
  return new Blob(['%PDF'], { type: 'application/pdf' })
}

function textPdf (text: string): jest.Mock {
  return jest.fn(async () => ({ text }))
}

describe('parseStatementsFromFiles', () => {
  it('parses every selected file', async () => {
    const result = await parseStatementsFromFiles([pdf(), pdf()], textPdf(STATEMENT))

    expect(result).toHaveLength(2)
    expect(result[0].transactions[0].id).toBe('94000000000031')
  })

  it('accepts an empty MIME type reported by the picker', async () => {
    const blob = new Blob(['%PDF'], { type: '' })

    await expect(parseStatementsFromFiles([blob], textPdf(STATEMENT))).resolves.toHaveLength(1)
  })

  it('rejects a non-PDF file before reading it', async () => {
    const read = textPdf(STATEMENT)

    await expect(parseStatementsFromFiles([new Blob(['x'], { type: 'text/plain' })], read)).rejects.toBeInstanceOf(TemporaryError)
    expect(read).not.toHaveBeenCalled()
  })

  it('reports a PDF from another bank as a user error', async () => {
    await expect(parseStatementsFromFiles([pdf()], textPdf('IZVOD Some Other Bank'))).rejects.toEqual(
      expect.objectContaining({ message: 'Izabrani fajl nije izvod Yettel Bank' })
    )
  })

  it('reports an unreadable PDF as a user error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const read = jest.fn(async () => { throw new Error('Invalid PDF structure') })

    await expect(parseStatementsFromFiles([pdf()], read)).rejects.toBeInstanceOf(TemporaryError)
  })

  it('fails the whole import when one of several files breaks the parser', async () => {
    const read = jest.fn()
      .mockResolvedValueOnce({ text: STATEMENT })
      .mockResolvedValueOnce({ text: STATEMENT.replace('1 Uplata', '7 Uplata') })

    const promise = parseStatementsFromFiles([pdf(), pdf()], read)

    await expect(promise).rejects.toThrow('cannot parse Yettel Bank statement row 1')
    await expect(promise).rejects.not.toBeInstanceOf(TemporaryError)
  })
})
