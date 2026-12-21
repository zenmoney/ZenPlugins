import { getString } from '../../../types/get'
import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../index'
import { manifest } from '../ZenmoneyManifest'
import source from './convertReceipt-01.json'

// Public efiskalizimi-app.tatime.gov.al QR in receipts.csv.gz and complete receipt response, 2026-12-21.
const value = 'https://efiskalizimi-app.tatime.gov.al/invoice-check/#/verify?iic=511CCCBE6BD28F7ECE7B36BB22251259&tin=L66403006M&crtd=2023-10-05T15:31:38+02:00&prc=6688.00'
const args = { code: { format: 'qr' as const, value }, isInBackground: true }
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { locale: 'en' } }) })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

const endpoint = 'https://efiskalizimi-app.tatime.gov.al/invoice-check/api/verifyInvoice'
test('retrieves all 20 items, local issue time, included VAT and cash settlement', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
  fetchMock.postOnce(endpoint, { body: JSON.stringify(source) })
  await expect(fetchReceipt(args)).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'ALL',
      operation: 'unknown',
      id: '7b9f1bbb-11a9-4efa-a6ba-8547a2cd2834',
      issuedAt: { date: '2023-10-05', time: '15:31:38', utcOffsetMinutes: 120 },
      merchant: {
        name: 'FERAMARK',
        identifiers: [{ countryCode: 'AL', scheme: 'NUIS', value: 'L66403006M' }],
        address: 'Shkodra, Lagjja Salo Halili, Rruga Skender Halili, Sheshi prane kompleksit tregtar Bexhisten, godine12, kati I-re'
      },
      totalAmount: '6688',
      payments: [{ method: 'cash', amount: '6688' }],
      items: [
        { name: 'VAJ SALLATE BERATI 1.4 L..', quantity: '1', unit: 'cop', unitPrice: '650', totalAmount: '650', adjustments: [{ kind: 'tax', amount: '108.33', percent: '20', baseAmount: '541.67' }] },
        { name: 'VERE E BARDHE SKENDERBEU 3L', quantity: '1', unit: 'cop', unitPrice: '579', totalAmount: '579', adjustments: [{ kind: 'tax', amount: '96.5', percent: '20', baseAmount: '482.5' }] },
        { name: 'BONDUELLE MEXICANA 430GR', quantity: '1', unit: 'cop', unitPrice: '200', totalAmount: '200', adjustments: [{ kind: 'tax', amount: '33.33', percent: '20', baseAmount: '166.67' }] },
        { name: 'BIRRE PERONI 0.5L..', quantity: '6', unit: 'cop', unitPrice: '85', totalAmount: '510', adjustments: [{ kind: 'tax', amount: '85', percent: '20', baseAmount: '425' }] },
        { name: 'MAJDANOZ', quantity: '1', unit: 'cop', unitPrice: '55', totalAmount: '55', adjustments: [{ kind: 'tax', amount: '9.17', percent: '20', baseAmount: '45.83' }] },
        { name: 'ULLINJ TE ZI.', quantity: '1', unit: 'cop', unitPrice: '245', totalAmount: '245', adjustments: [{ kind: 'tax', amount: '40.83', percent: '20', baseAmount: '204.17' }] },
        { name: 'SAN CARLO PIU GUSTO', quantity: '2', unit: 'cop', unitPrice: '205', totalAmount: '410', adjustments: [{ kind: 'tax', amount: '68.33', percent: '20', baseAmount: '341.67' }] },
        { name: 'VAJ ULLIRI HIMARA 1.45 LT.', quantity: '1', unit: 'cop', unitPrice: '899', totalAmount: '899', adjustments: [{ kind: 'tax', amount: '149.83', percent: '20', baseAmount: '749.17' }] },
        { name: 'MIX PERIMESH PER SUPE 50GR', quantity: '1', unit: 'cop', unitPrice: '100', totalAmount: '100', adjustments: [{ kind: 'tax', amount: '16.67', percent: '20', baseAmount: '83.33' }] },
        { name: 'KAFE LAVAZZA CREMA & GUSTO 250GR', quantity: '3', unit: 'cop', unitPrice: '299', totalAmount: '897', adjustments: [{ kind: 'tax', amount: '149.5', percent: '20', baseAmount: '747.5' }] },
        { name: 'MAKARONA LUCIA VERMICELLI', quantity: '1', unit: 'cop', unitPrice: '65', totalAmount: '65', adjustments: [{ kind: 'tax', amount: '10.83', percent: '20', baseAmount: '54.17' }] },
        { name: 'VI CRUNCH MUSLI LAJTHI&MOLLE', quantity: '1', unit: 'cop', unitPrice: '249', totalAmount: '249', adjustments: [{ kind: 'tax', amount: '41.5', percent: '20', baseAmount: '207.5' }] },
        { name: 'PANTENE PURPLE BALSAM', quantity: '1', unit: 'cop', unitPrice: '550', totalAmount: '550', adjustments: [{ kind: 'tax', amount: '91.67', percent: '20', baseAmount: '458.33' }] },
        { name: 'THJERREZA  KOKERR VOGEL TEUTA 500GR', quantity: '1', unit: 'cop', unitPrice: '125', totalAmount: '125', adjustments: [{ kind: 'tax', amount: '20.83', percent: '20', baseAmount: '104.17' }] },
        { name: 'Tarator Tropical', quantity: '1', unit: 'cop', unitPrice: '100', totalAmount: '100', adjustments: [{ kind: 'tax', amount: '16.67', percent: '20', baseAmount: '83.33' }] },
        { name: 'COKOLLATE TERRAVITA DARK 100GR', quantity: '1', unit: 'cop', unitPrice: '165', totalAmount: '165', adjustments: [{ kind: 'tax', amount: '27.5', percent: '20', baseAmount: '137.5' }] },
        { name: 'CONFINA MILK 100G', quantity: '1', unit: 'cop', unitPrice: '115', totalAmount: '115', adjustments: [{ kind: 'tax', amount: '19.17', percent: '20', baseAmount: '95.83' }] },
        { name: 'COKOLLATE E BARDHE BREAK ..', quantity: '1', unit: 'cop', unitPrice: '150', totalAmount: '150', adjustments: [{ kind: 'tax', amount: '25', percent: '20', baseAmount: '125' }] },
        { name: 'VERE E KUQE SKENDERBEU 3L', quantity: '1', unit: 'cop', unitPrice: '579', totalAmount: '579', adjustments: [{ kind: 'tax', amount: '96.5', percent: '20', baseAmount: '482.5' }] },
        { name: 'QESE E MADHE E TRASHE', quantity: '3', unit: 'cop', unitPrice: '15', totalAmount: '45', adjustments: [{ kind: 'tax', amount: '7.5', percent: '20', baseAmount: '37.5' }] }
      ]
    }
  })
  expect(Object.fromEntries(new URLSearchParams(String(fetchMock.lastOptions()?.body)))).toEqual({
    iic: '511CCCBE6BD28F7ECE7B36BB22251259', tin: 'L66403006M', dateTimeCreated: '2023-10-05T15:31:38+02:00'
  })
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).toContain('verifyInvoice')
  expect(logs).toContain('FERAMARK')
  expect(logs).not.toContain(getString(source, 'iicSignature'))
  expect(ZenMoney.locale).toBe('sq')
})

// A failed lookup must retain the original reportable error.
test('[model] propagates a verification failure', async () => {
  const failure = new Error('Offline')
  fetchMock.postOnce(endpoint, { throws: failure })
  await expect(fetchReceipt(args)).rejects.toBe(failure)
})

// A foreign URL must never select a network destination.
test('[model] ignores nested receipt URLs without making a request', async () => {
  const code = { ...args.code, value: 'https://other.invalid/?next=' + value }
  await expect(fetchReceipt({ ...args, code })).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})
