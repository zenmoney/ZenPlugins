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
          kind: 'current',
          instrument: 'RSD',
          balance: 11072.98,
          available: 11072.98,
          balanceDate: '2026-10-31',
          productName: 'Multivalutni račun - rezidenti',
          holderName: 'Petar Petrović',
          termDeposit: null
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
    expect(() => parseStatement('some other bank document')).toThrow('not a Yettel Bank statement')
  })

  it('parses a multi-page statement with wrapped currencies, page footers and an overdraft', () => {
    const text = `

IZVOD
Štampano: 02.12.2026
Broj računa:  115000000000000000
Izvod po valuti:  RSD
Promet za period: 01.09.2026  -  30.09.2026
Raspoloživa sredstva:  19.700,00
Rb. Opis transakcije Dat. knjiženja Dat. valute Isplata Uplata Stanje
Prethodno stanje


01.09.2026 01.09.2026 0,00 0,00 1.000,00
Izvršeni nalozi
1 GooglePay STARI GRAD, BAR Kurs: 122.0658
Ref. [94000000000011]   Originalni iznos : 10,00   Originalna valuta :
EUR
09.09.2026 08.09.2026 1.220,66 0,00 -220,66


  Multivalutni račun - rezidenti

Datum izvoda: 30.09.2026
Izvod broj:  5
1 od 2
Yettel Bank ad Beograd
Omladinskih brigada 88
11070   Novi Beograd
Račun Banke : 908-11501-07

2 POLAR* SHOP, SAN FRANCISCO Kurs: 122.0598
Ref. [94000000000012]   Originalni iznos : 25,00   Originalna valuta :
USD
10.09.2026 09.09.2026 3.051,50 0,00 -3.272,16
3 PETAR PETROVIĆ, BEOGRAD

Ref. [00400000000013]
30.09.2026 30.09.2026 0,00 2.972,16 -300,00
Novo stanje


30.09.2026 30.09.2026 4.272,16 2.972,16 -300,00
2 od 2
Yettel Bank ad Beograd`

    expect(parseStatement(text)).toEqual([
      {
        account: {
          accountNumber: '115000000000000000',
          kind: 'current',
          instrument: 'RSD',
          balance: -300,
          available: 19700,
          balanceDate: '2026-09-30',
          productName: 'Multivalutni račun - rezidenti',
          holderName: null,
          termDeposit: null
        },
        transactions: [
          { id: '94000000000011', date: '2026-09-08', amount: -1220.66, originalAmount: -10, originalInstrument: 'EUR', description: 'GooglePay STARI GRAD, BAR' },
          { id: '94000000000012', date: '2026-09-09', amount: -3051.5, originalAmount: -25, originalInstrument: 'USD', description: 'POLAR* SHOP, SAN FRANCISCO' },
          { id: '00400000000013', date: '2026-09-30', amount: 2972.16, originalAmount: null, originalInstrument: null, description: 'PETAR PETROVIĆ, BEOGRAD' }
        ]
      }
    ])
  })

  it('rejects a row whose number breaks the sequence instead of borrowing a page footer', () => {
    const text = `IZVOD
Broj računa:  115000000000000000
Izvod po valuti:  RSD
Raspoloživa sredstva:  100,00
1 od 2
Ref. [94000000000021]
09.09.2026 08.09.2026 0,00 100,00 100,00
Novo stanje
30.09.2026 30.09.2026 0,00 100,00 100,00
Datum izvoda: 30.09.2026
Yettel Bank ad Beograd`

    expect(() => parseStatement(text)).toThrow('cannot parse Yettel Bank statement row 1 (Ref. 94000000000021)')
  })
})
