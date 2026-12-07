import { TemporaryError, UserInteractionError } from '../../../errors'

jest.mock('../../../common/pdfUtils', () => ({
  parsePdf: async () => ({
    text: `IZVOD
Broj računa:  115000000000000000
Izvod po valuti:  RSD
Raspoloživa sredstva:  100,00
1 Uplata
Ref. [94000000000041]
05.01.2020 05.01.2020 0,00 100,00 100,00
Novo stanje
31.01.2020 31.01.2020 0,00 100,00 100,00
Datum izvoda: 31.01.2020
Yettel Bank ad Beograd`
  })
}))
const { scrape } = jest.requireActual<typeof import('../index')>('../index')

const args = {
  preferences: { startDate: '2025-01-01T00:00:00.000Z' },
  fromDate: new Date('2025-01-01'),
  toDate: new Date('2026-12-01'),
  isFirstRun: true,
  isInBackground: false
}

function mockPick (impl: () => Promise<Blob[]>, skippedAccountIds: string[] = []): jest.Mock {
  const pick = jest.fn(impl)
  const isAccountSkipped = (id: string): boolean => skippedAccountIds.includes(id)
  global.ZenMoney = { ...global.ZenMoney, pickDocuments: pick, isAccountSkipped } as unknown as typeof ZenMoney
  return pick
}

describe('scrape', () => {
  it('imports every operation of the selected file regardless of fromDate and first run', async () => {
    mockPick(async () => [new Blob(['%PDF'], { type: 'application/pdf' })])

    const result = await scrape(args)

    expect(result).toEqual(expect.objectContaining({
      accounts: [expect.objectContaining({ id: '115000000000000000-RSD', balance: 100 })],
      transactions: [expect.objectContaining({ date: new Date('2020-01-05T00:00:00') })]
    }))
  })

  it('drops operations of an account the user skipped', async () => {
    mockPick(async () => [new Blob(['%PDF'], { type: 'application/pdf' })], ['115000000000000000-RSD'])

    const result = await scrape(args)

    expect(result).toEqual(expect.objectContaining({ transactions: [] }))
  })

  it('treats an empty selection as an error, not an empty import', async () => {
    mockPick(async () => [])

    await expect(scrape(args)).rejects.toBeInstanceOf(TemporaryError)
  })

  it('propagates the host rejection of file selection in the background', async () => {
    const rejection = new UserInteractionError()
    mockPick(async () => { throw rejection })

    await expect(scrape({ ...args, isInBackground: true })).rejects.toBe(rejection)
  })
})
