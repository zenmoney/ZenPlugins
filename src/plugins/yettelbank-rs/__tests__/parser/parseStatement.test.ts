import { parseStatement } from '../../parser'

// Source: real Yettel Bank RS monthly PDF izvod, extracted with the repository's
// parsePdf (pdf.js) exactly as the plugin reads it. Personal name, account number,
// address, merchant names and amounts are replaced with consistent public-safe
// values; the line structure, separators, Serbian number format, the "ÄŚ"→"Č"
// font artifact, and the running-balance relationship are preserved.
const STATEMENT = `

IZVOD
Štampano: 02.12.2026
Ime, ime roditelja i prezime:
Petar Petrović
Adresa:
BEOGRAD (NOVI BEOGRA, BULEVAR KRALJA ALEKSANDRA 1 11
Broj računa:  115000000000000000
Izvod po valuti:  RSD
Promet za period: 01.10.2026  -  31.10.2026
Raspoloživa sredstva:  11.072,98
Kamatna stopa na nedozvoljeno prekoračenje: 18.00 % Naziv racuna:Petar
Petrović
Kamatna stopa na pozitivno stanje:  0.00 %

Rb. Opis transakcije Dat. knjiženja Dat. valute Isplata Uplata Stanje
Prethodno stanje


01.10.2026 01.10.2026 0,00 0,00 10.000,00
Izvršeni nalozi
1 AdvantageYSCashBack
Ref. [35000000000001]
07.10.2026 07.10.2026 0,00 500,00 10.500,00
2 GooglePay PRODAVNICA 1, BEOGRAD
Ref. [94000000000001]
23.10.2026 23.10.2026 1.200,00 0,00 9.300,00
3 SHOP ONLINE, Amsterdam Kurs: 122.1016
Ref. [94000000000002]   Originalni iznos : 10,00   Originalna valuta : EUR
26.10.2026 25.10.2026 1.221,02 0,00 8.078,98
4 PETAR PETROVIĆ, BULEVAR KRALJA ARSENIJA ÄŚARNO

Ref. [50000000000001]
30.10.2026 30.10.2026 0,00 5.000,00 13.078,98
5 QR placanja - NIS A.D.
Ref. [99000000000001]
30.10.2026 30.10.2026 2.000,00 0,00 11.078,98
6 Mesečna naknada
Ref. [80000000000001]
31.10.2026 31.10.2026 6,00 0,00 11.072,98
Novo stanje


31.10.2026 31.10.2026 4.427,02 5.500,00 11.072,98


  Multivalutni račun - rezidenti

Datum izvoda: 31.10.2026
Izvod broj:  6
1 od 1
Yettel Bank ad Beograd
Omladinskih brigada 88
11070   Novi Beograd
Račun Banke : 908-11501-07
PIB:  100000049
Matični Broj:  17138669
www.yettelbank.rs
Korisnički servis:  +381 63 9005`

describe('parseStatement', () => {
  it('parses a monthly RSD statement with every observed operation kind', () => {
    expect(parseStatement(STATEMENT)).toEqual([
      {
        account: {
          accountNumber: '115000000000000000',
          instrument: 'RSD',
          balance: 11072.98,
          balanceDate: '2026-10-31',
          productName: 'Multivalutni račun - rezidenti'
        },
        transactions: [
          {
            id: '35000000000001',
            date: '2026-10-07',
            amount: 500,
            originalAmount: null,
            originalInstrument: null,
            description: 'AdvantageYSCashBack'
          },
          {
            id: '94000000000001',
            date: '2026-10-23',
            amount: -1200,
            originalAmount: null,
            originalInstrument: null,
            description: 'GooglePay PRODAVNICA 1, BEOGRAD'
          },
          {
            id: '94000000000002',
            date: '2026-10-25',
            amount: -1221.02,
            originalAmount: -10,
            originalInstrument: 'EUR',
            description: 'SHOP ONLINE, Amsterdam'
          },
          {
            id: '50000000000001',
            date: '2026-10-30',
            amount: 5000,
            originalAmount: null,
            originalInstrument: null,
            description: 'PETAR PETROVIĆ, BULEVAR KRALJA ARSENIJA ČARNO'
          },
          {
            id: '99000000000001',
            date: '2026-10-30',
            amount: -2000,
            originalAmount: null,
            originalInstrument: null,
            description: 'QR placanja - NIS A.D.'
          },
          {
            id: '80000000000001',
            date: '2026-10-31',
            amount: -6,
            originalAmount: null,
            originalInstrument: null,
            description: 'Mesečna naknada'
          }
        ]
      }
    ])
  })

  it('rejects a non-Yettel document', () => {
    expect(() => parseStatement('some other bank document')).toThrow('похоже, это не выписка Yettel Bank')
  })
})
