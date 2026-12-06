import { convertRow } from '../../statementConverters'
import { StatementRow } from '../../models'

// Rows are taken from the sanitized Yettel statement for 01.11.2026 - 30.11.2026 (see parser.test.ts).
describe('convertRow', () => {
  it.each<[string, StatementRow, string, string, string, unknown]>([
    [
      'card payment: value date is the purchase day, booking is two days later',
      { index: 18, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94775641059001', bookingDate: '2026-11-12', valueDate: '2026-11-10', outcome: 5616.36, income: 0, balance: 48624.53 },
      '115000000000000001-RSD',
      'RSD',
      '94775641059001',
      {
        hold: false,
        date: new Date('2026-11-10T00:00:00'),
        movements: [{ id: '94775641059001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -5616.36, fee: 0 }],
        merchant: { country: null, city: 'NOVI SAD', title: 'UNIVEREXPORT-MP083', mcc: null, location: null },
        comment: null
      }
    ],
    [
      'card payment: HTML entity in the merchant name and a truncated city',
      { index: 36, description: 'GooglePay NS SPORT FITNESS&amp;G, NOVI SAD', ref: '94777566695001', bookingDate: '2026-11-23', valueDate: '2026-11-20', outcome: 150, income: 0, balance: 28407.38 },
      '115000000000000001-RSD',
      'RSD',
      '94777566695001',
      {
        hold: false,
        date: new Date('2026-11-20T00:00:00'),
        movements: [{ id: '94777566695001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -150, fee: 0 }],
        merchant: { country: null, city: 'NOVI SAD', title: 'NS SPORT FITNESS&G', mcc: null, location: null },
        comment: null
      }
    ],
    [
      'QR payment keeps payee text with unresolved name/place boundary',
      { index: 22, description: 'QR placanja - EPS AD Beograd', ref: '87121730030001', bookingDate: '2026-11-13', valueDate: '2026-11-13', outcome: 9097.88, income: 0, balance: 38605.66 },
      '115000000000000001-RSD',
      'RSD',
      '87121730030001',
      {
        hold: false,
        date: new Date('2026-11-13T00:00:00'),
        movements: [{ id: '87121730030001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -9097.88, fee: 0 }],
        merchant: { fullTitle: 'EPS AD Beograd', mcc: null, location: null },
        comment: null
      }
    ],
    [
      'ATM cash deposit has the opposite cash movement',
      { index: 7, description: 'Uplata gotovine: ATM TC PROMENADA,', ref: '78316554307050', bookingDate: '2026-11-07', valueDate: '2026-11-07', outcome: 0, income: 329500, balance: 345053.88 },
      '115000000000000001-RSD',
      'RSD',
      '78316554307050',
      {
        hold: false,
        date: new Date('2026-11-07T00:00:00'),
        movements: [
          { id: '78316554307050', account: { id: '115000000000000001-RSD' }, invoice: null, sum: 329500, fee: 0 },
          { id: null, account: { type: 'cash', instrument: 'RSD', company: null, syncIds: null }, invoice: null, sum: -329500, fee: 0 }
        ],
        merchant: null,
        comment: null
      }
    ],
    [
      // Not present in the available statement yet: the deposit row above with the withdrawal wording
      'ATM cash withdrawal moves the money to cash',
      { index: 7, description: 'Isplata gotovine: ATM TC PROMENADA,', ref: '78316554307050', bookingDate: '2026-11-07', valueDate: '2026-11-07', outcome: 10000, income: 0, balance: 5553.88 },
      '115000000000000001-RSD',
      'RSD',
      '78316554307050',
      {
        hold: false,
        date: new Date('2026-11-07T00:00:00'),
        movements: [
          { id: '78316554307050', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -10000, fee: 0 },
          { id: null, account: { type: 'cash', instrument: 'RSD', company: null, syncIds: null }, invoice: null, sum: 10000, fee: 0 }
        ],
        merchant: null,
        comment: null
      }
    ],
    [
      'own-account transfer half is keyed by the shared 11-digit reference prefix',
      { index: 2, description: 'Interni transfer - Isplata TR', ref: '87121343310001', bookingDate: '2026-11-03', valueDate: '2026-11-03', outcome: 20000, income: 0, balance: 15000 },
      '115000000000000001-RSD',
      'RSD',
      '87121343310001',
      {
        hold: false,
        date: new Date('2026-11-03T00:00:00'),
        movements: [{ id: '87121343310001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -20000, fee: 0 }],
        merchant: null,
        comment: null,
        groupKeys: ['87121343310']
      }
    ],
    [
      'incoming payment with a payer text is kept as a comment',
      { index: 1, description: 'PETAR PETROVIC, BULEVAR KRALJA PETRA', ref: '50025207307001', bookingDate: '2026-11-03', valueDate: '2026-11-03', outcome: 0, income: 35000, balance: 35000 },
      '115000000000000001-RSD',
      'RSD',
      '50025207307001',
      {
        hold: false,
        date: new Date('2026-11-03T00:00:00'),
        movements: [{ id: '50025207307001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: 35000, fee: 0 }],
        merchant: null,
        comment: 'PETAR PETROVIC, BULEVAR KRALJA PETRA'
      }
    ],
    [
      'foreign currency income keeps the bank purpose text',
      { index: 1, description: 'POMOC I POKLONI', ref: '61700730370001', bookingDate: '2026-11-04', valueDate: '2026-11-04', outcome: 0, income: 2483, balance: 2483 },
      '115000000000000001-EUR',
      'EUR',
      '61700730370001',
      {
        hold: false,
        date: new Date('2026-11-04T00:00:00'),
        movements: [{ id: '61700730370001', account: { id: '115000000000000001-EUR' }, invoice: null, sum: 2483, fee: 0 }],
        merchant: null,
        comment: 'POMOC I POKLONI'
      }
    ],
    [
      'savings tax is an expense on the savings account',
      { index: 3, description: 'Porez - devizna štednja', ref: '35988462602001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 0.08, income: 0, balance: 2483.43 },
      '9130000000003-EUR',
      'EUR',
      '35988462602001',
      {
        hold: false,
        date: new Date('2026-11-30T00:00:00'),
        movements: [{ id: '35988462602001', account: { id: '9130000000003-EUR' }, invoice: null, sum: -0.08, fee: 0 }],
        merchant: null,
        comment: 'Porez - devizna štednja'
      }
    ]
  ])('%s', (_, row, accountId, currency, movementId, expected) => {
    expect(convertRow(row, accountId, currency, movementId)).toEqual(expected)
  })
})
