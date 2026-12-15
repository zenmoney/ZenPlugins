import * as fs from 'fs'
import * as path from 'path'
import { TemporaryError, UserInteractionError, ZPAPIError } from '../../../errors'
import { readStatements } from '../api'

// Complete anonymized IBT24 statement text; see parser/parseStatement.test.ts for its provenance
const STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2026-11.txt'), 'utf8')

function selectedFile (type: string): Blob {
  return { type } as unknown as Blob
}

let pickDocuments: jest.Mock

beforeEach(() => {
  pickDocuments = jest.fn()
  global.ZenMoney = { pickDocuments } as unknown as typeof ZenMoney
})

describe('readStatements', () => {
  it('asks for PDF files and parses every selected statement, including an empty Android MIME type', async () => {
    pickDocuments.mockResolvedValue([selectedFile('application/pdf'), selectedFile('')])
    const readPdf = jest.fn(async () => ({ text: STATEMENT_TEXT }))

    const statements = await readStatements(readPdf)

    expect(pickDocuments).toHaveBeenCalledWith(['application/pdf'], true)
    expect(readPdf).toHaveBeenCalledTimes(2)
    expect(statements.map(statement => [statement.accountNumber, statement.periodEnd, statement.rows.length])).toEqual([
      ['20228840000000000001', '04.12.2026', 92],
      ['20228840000000000001', '04.12.2026', 92]
    ])
  })

  // [model] Required input: an empty selection must not become an empty successful import
  it('asks the user to select a statement when nothing was selected', async () => {
    pickDocuments.mockResolvedValue([])
    const readPdf = jest.fn()

    const error = await readStatements(readPdf).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(TemporaryError)
    expect((error as Error).message).toBe('Выберите PDF-файл выписки IBT24, чтобы импортировать операции.')
    expect(readPdf).not.toHaveBeenCalled()
  })

  // [model] A file of another type is a user mistake, reported before reading any file
  it('rejects a selected file that is not a PDF', async () => {
    pickDocuments.mockResolvedValue([selectedFile('application/pdf'), selectedFile('image/jpeg')])
    const readPdf = jest.fn()

    const error = await readStatements(readPdf).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(TemporaryError)
    expect((error as Error).message).toBe('Выписка должна быть в формате PDF. Сохраните выписку из приложения IBT24 в PDF и выберите её снова.')
    expect(readPdf).not.toHaveBeenCalled()
  })

  // [model] A PDF without any IBT marker is a user mistake, not a changed statement layout
  it('rejects a PDF that is not an IBT document', async () => {
    pickDocuments.mockResolvedValue([selectedFile('application/pdf')])

    const error = await readStatements(async () => ({ text: 'Unrelated document\nPage 1' })).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(TemporaryError)
    expect((error as Error).message).toBe('Выбранный файл не является выпиской IBT. Сформируйте выписку по счёту в приложении IBT24 и выберите её PDF-файл.')
  })

  // [model] Background runs cannot show the file picker: the host rejection propagates unchanged
  it('propagates the host UserInteractionError without reading files', async () => {
    const rejection = new UserInteractionError()
    pickDocuments.mockRejectedValue(rejection)
    const readPdf = jest.fn()

    await expect(readStatements(readPdf)).rejects.toBe(rejection)
    expect(readPdf).not.toHaveBeenCalled()
  })

  // [model] An unreadable PDF remains an ordinary reportable error
  it('propagates a PDF reading failure unchanged', async () => {
    pickDocuments.mockResolvedValue([selectedFile('application/pdf')])
    const failure = new Error('Invalid PDF structure')

    const error = await readStatements(async () => { throw failure }).catch((e: unknown) => e)

    expect(error).toBe(failure)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })
})
