import { convertTransaction, selectCardTransactionsForImport } from '../../converters'
import { parseCardTransaction } from '../../fetchApi'
import { AccountOrCard, AccountType } from '../../../../types/zenmoney'
import { CardTransaction } from '../../models'

it('preserves the wallet debit and fee when the merchant currency is empty', () => {
  // Report 269043 (build 27) contains only the output. This complete card record
  // comes from query-asset-records in report 162971 (build 21), with IDs replaced.
  const raw = {
    pan4: '1111',
    pan6: '111111',
    tradeStatus: '1',
    side: '1',
    basicAmount: '0.860000000000000000',
    basicCurrency: 'USD',
    transactionAmount: '0.840000000000000000',
    transactionCurrency: 'USD',
    txnCreate: '1790934105000',
    merchCountry: 'ARM',
    merchCity: 'YEREVAN',
    merchName: 'YANDEX GO',
    txnId: '111111111111111111',
    declinedReason: '0',
    totalFees: '0.02000000',
    uid: '11111111',
    transactionCurrencyAmount: '0.8600000000',
    fxPad: '0E-8',
    interchangeFee: '0E-18',
    billAmount: '0.840000000000000000',
    paidAmount: '303.000000000000000000',
    paidCurrency: '',
    bonusAmount: '0E-18',
    foreignTransactionFee: '0.02000000',
    totalTax: '0',
    paidFiat: '0.000000000000000000',
    withdrawalFee: '0',
    status: '1',
    orderNo: '1111111111111111111111111111_11111111',
    mccCode: '4121',
    merchCategoryDesc: '4121',
    cryptoSold: true,
    cryptoBuy: false,
    cryptoBuyAmount: '0',
    cryptoBuyCurrency: ''
  }
  const account: AccountOrCard = {
    id: 'bybit_funding',
    type: AccountType.checking,
    title: 'Bybit Funding',
    instrument: 'USDT',
    balance: null,
    syncIds: ['bybit_funding']
  }
  expect(convertTransaction(parseCardTransaction(raw), account)).toEqual({
    hold: true,
    date: new Date('2026-10-02T09:41:45Z'),
    movements: [{
      id: '111111111111111111',
      account: { id: 'bybit_funding' },
      sum: -0.84,
      fee: -0.02,
      invoice: null
    }],
    merchant: { title: 'YANDEX GO', country: 'ARM', city: 'YEREVAN', mcc: 4121, location: null },
    comment: 'Place: YEREVAN, ARM'
  })
})

const bybitCardAccount: AccountOrCard = {
  id: 'bybit_funding',
  type: AccountType.checking,
  title: 'Bybit Funding',
  instrument: 'USDT',
  balance: 100,
  syncIds: ['bybit_funding']
}

function baseEntry (overrides: Partial<CardTransaction> = {}): CardTransaction {
  return {
    txnId: 'TXN1',
    orderNo: null,
    side: '3',
    tradeStatus: '1',
    txnCreate: '1672211918471',
    basicAmount: 101.5,
    basicCurrency: 'USD',
    baseAmount: 101.5,
    paidAmount: 101.5,
    paidCurrency: 'USDT',
    transactionAmount: 100,
    transactionCurrency: 'USD',
    transactionCurrencyAmount: 100,
    merchName: null,
    merchCity: null,
    merchCountry: null,
    mccCode: null,
    merchCategoryDesc: null,
    pan4: null,
    declinedReason: null,
    totalFees: 0,
    ...overrides
  }
}

describe('convertTransaction', () => {
  it('converts the cleared-purchase example from the Bybit docs into the USDT wallet unit', () => {
    // Sample fields mirror
    //   https://bybit-exchange.github.io/docs/v5/bybit-card/asset-records
    const entry = baseEntry({
      txnId: 'TXN20230101001',
      orderNo: 'ORD20230101001',
      side: '3',
      tradeStatus: '1',
      txnCreate: '1672211918471',
      basicAmount: 101.5,
      basicCurrency: 'USD',
      paidAmount: 101.5,
      paidCurrency: 'USD',
      transactionAmount: 100,
      transactionCurrency: 'USD',
      merchName: 'Amazon',
      merchCity: 'New York',
      merchCountry: 'US',
      mccCode: 5411,
      merchCategoryDesc: 'Grocery Stores',
      pan4: '1234',
      totalFees: 1.5
    })
    expect(convertTransaction(entry, bybitCardAccount)).toEqual({
      hold: false,
      date: new Date(1672211918471),
      movements: [{
        id: 'TXN20230101001',
        account: { id: 'bybit_funding' },
        invoice: { sum: -101.5, instrument: 'USD' },
        sum: -100,
        fee: -1.5
      }],
      merchant: {
        title: 'Amazon',
        country: 'US',
        city: 'New York',
        mcc: 5411,
        location: null
      },
      comment: 'Place: New York, US'
    })
  })

  it('keeps a paid-currency invoice when it differs from the USDT wallet unit', () => {
    const entry = baseEntry({
      basicAmount: 108,
      basicCurrency: 'USD',
      transactionAmount: 100,
      paidCurrency: 'EUR',
      paidAmount: 92.75
    })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect(tx?.movements[0]).toEqual({
      id: 'TXN1',
      account: { id: 'bybit_funding' },
      invoice: { sum: -92.75, instrument: 'EUR' },
      sum: -108,
      fee: 0
    })
  })

  it('marks an in-progress authorization (side=1, tradeStatus=0) as a hold', () => {
    const entry = baseEntry({
      side: '1',
      tradeStatus: '0',
      merchName: 'STARBUCKS',
      mccCode: 5814
    })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect(tx?.hold).toBe(true)
    expect(tx?.movements[0].sum).toBe(-101.5)
  })

  it('converts a refund (side=5) into a positive USD movement', () => {
    const entry = baseEntry({
      txnId: 'REFUND-1',
      side: '5',
      tradeStatus: '1',
      basicAmount: 12.34,
      transactionAmount: 12.34,
      merchName: 'AMAZON.DE',
      mccCode: 5942
    })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect(tx?.movements[0].sum).toBe(12.34)
    expect(tx?.hold).toBe(false)
  })

  it('returns null for declined transactions (tradeStatus=2)', () => {
    expect(convertTransaction(baseEntry({ tradeStatus: '2' }), bybitCardAccount)).toBeNull()
  })

  it('returns null for reversal entries (tradeStatus=3)', () => {
    expect(convertTransaction(baseEntry({ tradeStatus: '3' }), bybitCardAccount)).toBeNull()
  })

  it('returns null for ambiguous sides (auth reversal, refund-request, etc.)', () => {
    for (const side of ['2', '4', '8', '9', '10', '11']) {
      expect(convertTransaction(baseEntry({ side }), bybitCardAccount)).toBeNull()
    }
  })

  it('omits the invoice when transaction currency equals the USDT account unit', () => {
    const entry = baseEntry({
      paidCurrency: 'USDT',
      transactionAmount: 50,
      basicAmount: 51.25
    })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect(tx?.movements[0].invoice).toBeNull()
    expect(tx?.movements[0].sum).toBe(-51.25)
  })

  it('builds a generic merchant title when only an MCC is present', () => {
    const entry = baseEntry({ merchName: null, merchCategoryDesc: null, mccCode: 5411 })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect(tx?.merchant).toEqual({
      title: 'Bybit Card',
      country: null,
      city: null,
      mcc: 5411,
      location: null
    })
  })

  it('uses the category description when there is no merchant name', () => {
    const entry = baseEntry({ merchName: null, merchCategoryDesc: 'Grocery Stores' })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect((tx?.merchant as { title: string }).title).toBe('Grocery Stores')
  })

  it('emits null merchant when there is no merchant info at all', () => {
    const entry = baseEntry({
      side: '13',
      merchName: null,
      merchCategoryDesc: null,
      merchCity: null,
      merchCountry: null,
      mccCode: null
    })
    const tx = convertTransaction(entry, bybitCardAccount)
    expect(tx?.merchant).toBeNull()
  })
})

describe('selectCardTransactionsForImport', () => {
  it('keeps all financial entries and only in-progress authorization entries', () => {
    const financial = [
      baseEntry({ txnId: 'FIN-1', tradeStatus: '1' }),
      baseEntry({ txnId: 'FIN-2', tradeStatus: '3' })
    ]
    const auth = [
      baseEntry({ txnId: 'AUTH-PENDING', tradeStatus: '0' }),
      baseEntry({ txnId: 'AUTH-COMPLETED', tradeStatus: '1' }),
      baseEntry({ txnId: 'AUTH-DECLINED', tradeStatus: '2' })
    ]

    expect(selectCardTransactionsForImport(financial, auth).map(entry => entry.txnId)).toEqual([
      'FIN-1',
      'FIN-2',
      'AUTH-PENDING'
    ])
  })
})
