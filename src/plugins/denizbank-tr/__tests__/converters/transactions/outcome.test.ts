import { AccountTransaction, CardTransaction } from '../../../api'
import { convertMerchant, convertTransaction } from '../../../converters'
import { Account } from '../../../../../types/zenmoney'

// The first two cases existed before the merchant was read from the description. The other purchases are as returned by
// stored sync results of 3 and 5 Nov 2026 and of 31 Jan 2026. A stored report masks the raw activity values, so each of
// them carries the fields the conversion reads with the values of the returned transaction; the card name is the
// `description` of the card record that the sync matched to the activity by card digits and date. The sync of 5 Nov
// covers 21 Oct – 5 Nov 2026; its activities of 20 Oct have no card records, and the records of their card are known
// from the other activities of the period. Card digits are replaced, other values are as observed.
describe('convertTransaction', () => {
  it('should convert basic transaction', () => {
    const accountTransaction: AccountTransaction = {
      date: new Date('2022-12-23T00:01:48.0000000+03:00'),
      description: 'Harcama - AVKAN ECZANESI ANTALYA TR  (POS - ****9753)',
      amount: -40.36,
      remainingBalance: 20044.62,
      currency: 'TRY',
      usageType: 'Outcome',
      id: 'transaction_123'
    }

    const account = { id: 'B7C94FAC', instrument: 'RUB' }

    expect(convertTransaction(accountTransaction, account as Account)).toEqual({
      hold: false,
      date: new Date('2022-12-22T21:01:48.000Z'),
      movements: [
        {
          id: 'transaction_123',
          account: { id: 'B7C94FAC' },
          sum: -40.36,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'AVKAN ECZANESI', city: 'ANTALYA', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  it('should convert transaction with card in another currency', () => {
    const accountTransaction: AccountTransaction = {
      date: new Date('2022-12-23T00:01:48.0000000+03:00'),
      description: 'Harcama - AVKAN ECZANESI ANTALYA TR  (POS - ****9753)',
      amount: -40.36,
      remainingBalance: 20044.62,
      currency: 'TRY',
      usageType: 'Outcome',
      id: 'transaction_123'
    }

    const account: Pick<Account, 'id' | 'instrument'> = {
      id: 'B7C94FAC',
      instrument: 'RUB'
    }

    const cardTransaction: CardTransaction = {
      date: new Date('2022-12-23T00:01:49.0000000+03:00'),
      name: 'Card Name',
      amount: -2,
      currency: 'USD',
      description: 'Card Description',
      usageType: 'Outcome'
    }

    expect(convertTransaction(accountTransaction, account, cardTransaction)).toEqual({
      hold: false,
      date: new Date('2022-12-22T21:01:48.000Z'),
      movements: [
        {
          id: 'transaction_123',
          account: { id: 'B7C94FAC' },
          sum: -40.36,
          fee: 0,
          invoice: {
            instrument: 'USD',
            sum: -2
          }
        }
      ],
      merchant: { title: 'AVKAN ECZANESI', city: 'ANTALYA', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  const tryAccount: Pick<Account, 'id'> = { id: 'try_account' }

  it('separates the name of 24 characters from the city without a card record', () => {
    const activity = {
      id: 'pos_purchase',
      date: new Date('2026-09-30T17:58:11+03:00'),
      amount: -713.95,
      currency: 'TRY',
      description: 'Harcama - MIGROS-TASUCU PARK SILIF MERSIN TR  (POS - ****1111)'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-09-30T17:58:11+03:00'),
      movements: [
        {
          id: 'pos_purchase',
          account: { id: 'try_account' },
          sum: -713.95,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'MIGROS-TASUCU PARK SILIF', city: 'MERSIN', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  it('keeps the spelling of a mixed-case city', () => {
    const activity = {
      id: 'internet_purchase',
      date: new Date('2026-09-30T13:04:03+03:00'),
      amount: -642.98,
      currency: 'TRY',
      description: 'Harcama - TRENDYOL Istanbul TR  (INTERNET - ****1111)'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-09-30T13:04:03+03:00'),
      movements: [
        {
          id: 'internet_purchase',
          account: { id: 'try_account' },
          sum: -642.98,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'TRENDYOL', city: 'Istanbul', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  it('keeps the digits of the name', () => {
    const activity = {
      id: 'numbered_purchase',
      date: new Date('2026-10-20T19:49:28+03:00'),
      amount: -13.9,
      currency: 'TRY',
      description: 'Harcama - CARREFOURSA 3339 ICEL TR  (POS - ****2222)'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-20T19:49:28+03:00'),
      movements: [
        {
          id: 'numbered_purchase',
          account: { id: 'try_account' },
          sum: -13.9,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'CARREFOURSA 3339', city: 'ICEL', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  // A name of 20 characters and a city of 6 leave the last space indistinguishable from a space inside a longer name
  // that the bank cut; without the card record the boundary is not established.
  it('leaves the name and the city together when the boundary is not established', () => {
    const activity = {
      id: 'unresolved_purchase',
      date: new Date('2026-10-20T17:56:07+03:00'),
      amount: -219.9,
      currency: 'TRY',
      description: 'Harcama - MIGROS-MENDERES MJET MERSIN TR  (POS - ****2222)'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-20T17:56:07+03:00'),
      movements: [
        {
          id: 'unresolved_purchase',
          account: { id: 'try_account' },
          sum: -219.9,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { fullTitle: 'MIGROS-MENDERES MJET MERSIN TR', mcc: null, location: null },
      comment: null
    })
  })

  // The same purchase with the descriptions of the 15 records that the sync matched to the other activities of its
  // card, in alphabetical order. It lies before the requested period, so it has no record of its own.
  it('separates the name of a purchase without a card record from the city with the records of its card', () => {
    const activity = {
      id: 'purchase_before_period',
      date: new Date('2026-10-20T17:56:07+03:00'),
      amount: -219.9,
      currency: 'TRY',
      description: 'Harcama - MIGROS-MENDERES MJET MERSIN TR  (POS - ****2222)'
    }
    const knownNames = [
      'ANANAS CAFE',
      'CAKIR KARDESLER UNLU MAM',
      'CARREFOUR MEZITLI MARVIS',
      'DEVELI SAHIL SITESIYONET',
      'GUZEL YALI MARKET',
      'KIOSK MEU DONER SERM',
      'LCWAIKIKI MERSIN MEZITLI',
      'MELIS HOBI VE YUN EVI',
      'MEZITLI POLISEVI',
      'MIGROS-MENDERES MJET',
      'OZCANLAR GIDA MAD.TU',
      'STEAMGAMES.COM 4259522',
      'TOPLU TASIMA UCRETI',
      'WL *STEAM PURCHASE',
      'YABERRY'
    ]

    expect(convertTransaction(activity, tryAccount, undefined, knownNames)).toEqual({
      hold: false,
      date: new Date('2026-10-20T17:56:07+03:00'),
      movements: [
        {
          id: 'purchase_before_period',
          account: { id: 'try_account' },
          sum: -219.9,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'MIGROS-MENDERES MJET', city: 'MERSIN', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  // The card record is the `description` of the record that the sync matched to the activity. Its amount is masked in
  // the stored report and carries the sum of the activity; it is not read, because the record is in the currency of
  // the account.
  it('takes the merchant from the matched card record and the place from the description', () => {
    const activity = {
      id: 'cut_name_purchase',
      date: new Date('2026-10-22T13:01:52+03:00'),
      amount: -35,
      currency: 'TRY',
      description: 'Harcama - CAKIR KARDESLER UNLU MAMUICEL TR  (POS - ****2222)'
    }
    const cardRecord = { amount: -35, currency: 'TRY', description: 'CAKIR KARDESLER UNLU MAM' }

    expect(convertTransaction(activity, tryAccount, cardRecord)).toEqual({
      hold: false,
      date: new Date('2026-10-22T13:01:52+03:00'),
      movements: [
        {
          id: 'cut_name_purchase',
          account: { id: 'try_account' },
          sum: -35,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'CAKIR KARDESLER UNLU MAM', city: 'ICEL', country: 'TR', mcc: null, location: null },
      comment: null
    })
  })

  it('takes the place of a foreign currency purchase from the description', () => {
    const activity = {
      id: 'foreign_purchase',
      date: new Date('2026-01-31T00:39:14+03:00'),
      amount: -271.37,
      currency: 'TRY',
      description: 'YD SANAL POS SATIŞ Kur:43.419500 529545******3333 6.25 USD-Google ADB TV App Man London GB'
    }
    const cardRecord = { amount: -6.25, currency: 'USD', description: 'Google ADB TV App Man' }

    expect(convertTransaction(activity, tryAccount, cardRecord)).toEqual({
      hold: false,
      date: new Date('2026-01-31T00:39:14+03:00'),
      movements: [
        {
          id: 'foreign_purchase',
          account: { id: 'try_account' },
          sum: -271.37,
          fee: 0,
          invoice: { sum: -6.25, instrument: 'USD' }
        }
      ],
      merchant: { title: 'Google ADB TV App Man', city: 'London', country: 'GB', mcc: null, location: null },
      comment: null
    })
  })
})

// Descriptions of stored transactions of 26–30 Nov 2026. No card record is observed for them, so the merchant is read
// from the description alone.
describe('convertMerchant without a card record', () => {
  it('leaves a cut name together with the city that follows it without a space', () => {
    expect(convertMerchant('Harcama - KAHVE DUNYASI-ANT.KNYALTIAntalya TR  (POS - ****4444)')).toEqual({
      fullTitle: 'KAHVE DUNYASI-ANT.KNYALTIAntalya TR',
      mcc: null,
      location: null
    })
  })

  it('does not take a city name inside the merchant name for the place', () => {
    expect(convertMerchant('Harcama - KOCTAS-MERSIN MEZITLI FIXMERSIN TR  (POS - ****6666)')).toEqual({
      fullTitle: 'KOCTAS-MERSIN MEZITLI FIXMERSIN TR',
      mcc: null,
      location: null
    })
  })

  it('leaves a foreign currency purchase together', () => {
    const description = 'YD SANAL POS SATIŞ Kur:52.020300 529545******5555 7.67 USD-GOOGLE *Meditopia Slee LONDON GB'

    expect(convertMerchant(description)).toEqual({
      fullTitle: 'GOOGLE *Meditopia Slee LONDON GB',
      mcc: null,
      location: null
    })
  })

  it('leaves a country that follows the city without a space in place', () => {
    const description = 'YD SANAL POS SATIŞ Kur:51.333000 529545******5555 6.00 USD-OPENAI *CHATGPT SUBSCR SAN FRANCISCOUS'

    expect(convertMerchant(description)).toEqual({
      fullTitle: 'OPENAI *CHATGPT SUBSCR SAN FRANCISCOUS',
      mcc: null,
      location: null
    })
  })
})
