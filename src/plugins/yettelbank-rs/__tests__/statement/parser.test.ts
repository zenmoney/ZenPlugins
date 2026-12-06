import * as fs from 'fs'
import * as path from 'path'
import { isYettelStatement, parseStatement } from '../../statementParser'

// Source: Yettel Bank PDF statement `IZVOD` for 01.11.2026 - 30.11.2026 (7 pages, 5 account sections),
// text extracted with the parsePdf page reader from src/common/pdfUtils.js.
// Sanitized for master: owner name, address and account numbers are replaced; everything else is unchanged.
const text = fs.readFileSync(path.join(__dirname, 'yettel-statement.txt'), 'utf-8')

describe('parseStatement', () => {
  it('parses every account section of the complete statement and verifies balances', () => {
    expect(parseStatement(text)).toEqual([
      {
        accountNumber: '115000000000000001',
        currency: 'RSD',
        kind: 'current',
        productTitle: 'Multivalutni račun - rezidenti',
        periodEnd: '2026-11-30',
        openingBalance: 0,
        closingBalance: 7318.71,
        termDeposit: null,
        rows: [
          { index: 1, description: 'PETAR PETROVIC, BULEVAR KRALJA PETRA', ref: '50025207307001', bookingDate: '2026-11-03', valueDate: '2026-11-03', outcome: 0, income: 35000, balance: 35000 },
          { index: 2, description: 'Interni transfer - Isplata TR', ref: '87121343310001', bookingDate: '2026-11-03', valueDate: '2026-11-03', outcome: 20000, income: 0, balance: 15000 },
          { index: 3, description: 'QR placanja - Yettel d.o.o. Beograd', ref: '87121346498001', bookingDate: '2026-11-03', valueDate: '2026-11-03', outcome: 4498, income: 0, balance: 10502 },
          { index: 4, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94774423886001', bookingDate: '2026-11-05', valueDate: '2026-11-05', outcome: 3523.12, income: 0, balance: 6978.88 },
          { index: 5, description: 'GooglePay GALEN PHARM, Beograd', ref: '94774423887001', bookingDate: '2026-11-05', valueDate: '2026-11-05', outcome: 1425, income: 0, balance: 5553.88 },
          { index: 6, description: 'Interni transfer - Uplata TR', ref: '87121437349007', bookingDate: '2026-11-05', valueDate: '2026-11-05', outcome: 0, income: 10000, balance: 15553.88 },
          { index: 7, description: 'Uplata gotovine: ATM TC PROMENADA,', ref: '78316554307050', bookingDate: '2026-11-07', valueDate: '2026-11-07', outcome: 0, income: 329500, balance: 345053.88 },
          { index: 8, description: 'Interni transfer - Isplata TR', ref: '87121519441001', bookingDate: '2026-11-07', valueDate: '2026-11-07', outcome: 290000, income: 0, balance: 55053.88 },
          { index: 9, description: 'Uplata gotovine: ATM TC PROMENADA,', ref: '78316562322050', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 0, income: 263000, balance: 318053.88 },
          { index: 10, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94774824864001', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 6765.79, income: 0, balance: 311288.09 },
          { index: 11, description: 'GooglePay MAELIA 33, NOVI SAD', ref: '94774824865001', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 400, income: 0, balance: 310888.09 },
          { index: 12, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94774949433001', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 159, income: 0, balance: 310729.09 },
          { index: 13, description: 'Interni transfer - Isplata TR', ref: '87121586719001', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 250000, income: 0, balance: 60729.09 },
          { index: 14, description: 'Interni transfer - Uplata TR', ref: '87121586828007', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 0, income: 500000, balance: 560729.09 },
          { index: 15, description: 'Prenos na racun', ref: '87121586863011', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 500000, income: 0, balance: 60729.09 },
          { index: 16, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94775076418001', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 3129.37, income: 0, balance: 57599.72 },
          { index: 17, description: 'GooglePay LIDL 174 NOVI SAD, NOVI SAD', ref: '94775188327001', bookingDate: '2026-11-10', valueDate: '2026-11-10', outcome: 3358.83, income: 0, balance: 54240.89 },
          { index: 18, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94775641059001', bookingDate: '2026-11-12', valueDate: '2026-11-10', outcome: 5616.36, income: 0, balance: 48624.53 },
          { index: 19, description: 'GooglePay DM DROGERIE MARKT J07G, NOVI SAD', ref: '94775641061001', bookingDate: '2026-11-12', valueDate: '2026-11-10', outcome: 592, income: 0, balance: 48032.53 },
          { index: 20, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94775641060001', bookingDate: '2026-11-12', valueDate: '2026-11-12', outcome: 85, income: 0, balance: 47947.53 },
          { index: 21, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94775837491001', bookingDate: '2026-11-12', valueDate: '2026-11-12', outcome: 243.99, income: 0, balance: 47703.54 },
          { index: 22, description: 'QR placanja - EPS AD Beograd', ref: '87121730030001', bookingDate: '2026-11-13', valueDate: '2026-11-13', outcome: 9097.88, income: 0, balance: 38605.66 },
          { index: 23, description: 'QR placanja - JKP INFORMATIKA NOVI SAD', ref: '87121735292001', bookingDate: '2026-11-13', valueDate: '2026-11-13', outcome: 17429.26, income: 0, balance: 21176.4 },
          { index: 24, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94775888651001', bookingDate: '2026-11-13', valueDate: '2026-11-13', outcome: 3251.67, income: 0, balance: 17924.73 },
          { index: 25, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94776109752001', bookingDate: '2026-11-16', valueDate: '2026-11-16', outcome: 73, income: 0, balance: 17851.73 },
          { index: 26, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94776320028001', bookingDate: '2026-11-16', valueDate: '2026-11-16', outcome: 124, income: 0, balance: 17727.73 },
          { index: 27, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94776531695001', bookingDate: '2026-11-16', valueDate: '2026-11-16', outcome: 3241.5, income: 0, balance: 14486.23 },
          { index: 28, description: 'GooglePay GALEN PHARM, Beograd', ref: '94776531696001', bookingDate: '2026-11-16', valueDate: '2026-11-16', outcome: 3285, income: 0, balance: 11201.23 },
          { index: 29, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94776994873001', bookingDate: '2026-11-18', valueDate: '2026-11-18', outcome: 4383.28, income: 0, balance: 6817.95 },
          { index: 30, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94776994874001', bookingDate: '2026-11-18', valueDate: '2026-11-18', outcome: 79, income: 0, balance: 6738.95 },
          { index: 31, description: 'Interni transfer - Uplata TR', ref: '87121925808007', bookingDate: '2026-11-18', valueDate: '2026-11-18', outcome: 0, income: 25000, balance: 31738.95 },
          { index: 32, description: 'GooglePay GOMEX DOO EVROPA, NOVI SAD', ref: '94777162609001', bookingDate: '2026-11-19', valueDate: '2026-11-18', outcome: 161.84, income: 0, balance: 31577.11 },
          { index: 33, description: 'GooglePay UNIVEREXPORT-MP085, NOVI SAD', ref: '94777162608001', bookingDate: '2026-11-19', valueDate: '2026-11-19', outcome: 149.99, income: 0, balance: 31427.12 },
          { index: 34, description: 'GooglePay MP466 HIPER MC NS, NOVI SAD', ref: '94777366091001', bookingDate: '2026-11-20', valueDate: '2026-11-19', outcome: 2471.74, income: 0, balance: 28955.38 },
          { index: 35, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94777366092001', bookingDate: '2026-11-20', valueDate: '2026-11-20', outcome: 398, income: 0, balance: 28557.38 },
          { index: 36, description: 'GooglePay NS SPORT FITNESS&amp;G, NOVI SAD', ref: '94777566695001', bookingDate: '2026-11-23', valueDate: '2026-11-20', outcome: 150, income: 0, balance: 28407.38 },
          { index: 37, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94777566696001', bookingDate: '2026-11-23', valueDate: '2026-11-23', outcome: 199, income: 0, balance: 28208.38 },
          { index: 38, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94777759189001', bookingDate: '2026-11-23', valueDate: '2026-11-23', outcome: 4603.37, income: 0, balance: 23605.01 },
          { index: 39, description: 'GooglePay NS SPORT FITNESS&amp;G, NOVI SAD', ref: '94777759190001', bookingDate: '2026-11-23', valueDate: '2026-11-23', outcome: 350, income: 0, balance: 23255.01 },
          { index: 40, description: 'GooglePay NS SPORT FITNESS&amp;G, NOVI SAD', ref: '94777759191001', bookingDate: '2026-11-23', valueDate: '2026-11-23', outcome: 150, income: 0, balance: 23105.01 },
          { index: 41, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94777949216001', bookingDate: '2026-11-24', valueDate: '2026-11-23', outcome: 1114.24, income: 0, balance: 21990.77 },
          { index: 42, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94778191296001', bookingDate: '2026-11-25', valueDate: '2026-11-25', outcome: 85, income: 0, balance: 21905.77 },
          { index: 43, description: 'GooglePay UNIVEREXPORT-MP085, NOVI SAD', ref: '94778440938001', bookingDate: '2026-11-26', valueDate: '2026-11-26', outcome: 614.98, income: 0, balance: 21290.79 },
          { index: 44, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94778516899001', bookingDate: '2026-11-27', valueDate: '2026-11-27', outcome: 3858.75, income: 0, balance: 17432.04 },
          { index: 45, description: 'GooglePay DM DROGERIE MARKT J07G, NOVI SAD', ref: '94778516900001', bookingDate: '2026-11-27', valueDate: '2026-11-27', outcome: 3771.9, income: 0, balance: 13660.14 },
          { index: 46, description: 'GooglePay Mix Markt 38103 NS, Novi Sad', ref: '94778622493001', bookingDate: '2026-11-30', valueDate: '2026-11-27', outcome: 660, income: 0, balance: 13000.14 },
          { index: 47, description: 'GooglePay MIKROMARKET NS, Sremska Kamen', ref: '94778622494001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 199, income: 0, balance: 12801.14 },
          { index: 48, description: 'GooglePay UNIVEREXPORT-MP083, NOVI SAD', ref: '94778849474001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 3903.77, income: 0, balance: 8897.37 },
          { index: 49, description: 'GooglePay MAYBE COFFEE, NOVI SAD', ref: '94778849475001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 1100, income: 0, balance: 7797.37 },
          { index: 50, description: 'GooglePay UNIVEREXPORT-MP085, NOVI SAD', ref: '94778981460001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 113.99, income: 0, balance: 7683.38 },
          { index: 51, description: 'GooglePay 213 - MAXI 257, NOVI SAD', ref: '94778981461001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 364.67, income: 0, balance: 7318.71 }
        ]
      },
      {
        accountNumber: '115000000000000001',
        currency: 'EUR',
        kind: 'current',
        productTitle: 'Multivalutni račun - rezidenti',
        periodEnd: '2026-11-30',
        openingBalance: 0,
        closingBalance: 0,
        termDeposit: null,
        rows: [
          { index: 1, description: 'POMOC I POKLONI', ref: '61700730370001', bookingDate: '2026-11-04', valueDate: '2026-11-04', outcome: 0, income: 2483, balance: 2483 },
          { index: 2, description: 'Interni transfer - Isplata TR', ref: '87121437400001', bookingDate: '2026-11-05', valueDate: '2026-11-05', outcome: 2483, income: 0, balance: 0 }
        ]
      },
      {
        accountNumber: '9110000000001',
        currency: 'RSD',
        kind: 'savings',
        productTitle: 'Dinarska štednja po viđenju',
        periodEnd: '2026-11-30',
        openingBalance: 0,
        closingBalance: 25076.95,
        termDeposit: null,
        rows: [
          { index: 1, description: 'Interni transfer', ref: '87121343310008', bookingDate: '2026-11-03', valueDate: '2026-11-03', outcome: 0, income: 20000, balance: 20000 },
          { index: 2, description: 'Interni transfer', ref: '87121437349002', bookingDate: '2026-11-05', valueDate: '2026-11-05', outcome: 10000, income: 0, balance: 10000 },
          { index: 3, description: 'Interni transfer', ref: '87121519441008', bookingDate: '2026-11-07', valueDate: '2026-11-07', outcome: 0, income: 290000, balance: 300000 },
          { index: 4, description: 'Interni transfer', ref: '87121586719008', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 0, income: 250000, balance: 550000 },
          { index: 5, description: 'Interni transfer', ref: '87121586828002', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 500000, income: 0, balance: 50000 },
          { index: 6, description: 'Interni transfer', ref: '87121925808002', bookingDate: '2026-11-18', valueDate: '2026-11-18', outcome: 25000, income: 0, balance: 25000 },
          { index: 7, description: 'Kamata - dinarska štednja', ref: '35988454661001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 0, income: 76.95, balance: 25076.95 }
        ]
      },
      {
        accountNumber: '9211000000002',
        currency: 'RSD',
        kind: 'termDeposit',
        productTitle: 'Dinarska oročena štednja 6M re',
        periodEnd: '2026-11-30',
        openingBalance: 0,
        closingBalance: 500000,
        termDeposit: { openDate: '2026-11-09', maturityDate: '2027-05-09', termMonths: 6, interestRate: 4.5 },
        rows: [
          { index: 1, description: 'Otvaranje oročene dinarske partije', ref: '87121586863008', bookingDate: '2026-11-09', valueDate: '2026-11-09', outcome: 0, income: 500000, balance: 500000 }
        ]
      },
      {
        accountNumber: '9130000000003',
        currency: 'EUR',
        kind: 'savings',
        productTitle: 'Devizna štednja po viđenju',
        periodEnd: '2026-11-30',
        openingBalance: 0,
        closingBalance: 2483.43,
        termDeposit: null,
        rows: [
          { index: 1, description: 'Interni transfer', ref: '87121437400009', bookingDate: '2026-11-05', valueDate: '2026-11-05', outcome: 0, income: 2483, balance: 2483 },
          { index: 2, description: 'Kamata - devizna štednja', ref: '35988462601001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 0, income: 0.51, balance: 2483.51 },
          { index: 3, description: 'Porez - devizna štednja', ref: '35988462602001', bookingDate: '2026-11-30', valueDate: '2026-11-30', outcome: 0.08, income: 0, balance: 2483.43 }
        ]
      }
    ])
  })

  it('recognizes a Yettel statement by its text', () => {
    expect(isYettelStatement(text)).toBe(true)
    expect(isYettelStatement('IZVOD\nAnother Bank ad Beograd')).toBe(false)
  })
})
