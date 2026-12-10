const extract = jest.fn()
jest.mock('pdf-extraction/lib/pdf-extraction', () => (...args: unknown[]) => extract(...args))
const { parsePdf } = jest.requireActual<typeof import('./pdfUtils')>('./pdfUtils')

it('[model] rejects when the PDF library substitutes empty text for an unreadable page', async () => {
  // pdf-extraction counts a missing page even though it skips its pagerender callback.
  extract.mockImplementationOnce(async (_bytes: unknown, options: { pagerender: (page: unknown) => Promise<string> }) => {
    const text = await options.pagerender({ getTextContent: async () => ({ items: [{ str: 'first page', transform: [0, 0, 0, 0, 0, 12] }] }) })
    return { text, numpages: 2 }
  })
  await expect(parsePdf(new Blob([]))).rejects.toThrow('1 of 2 PDF pages')
})
