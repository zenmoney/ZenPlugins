import { AccountType } from '../../../../../types/zenmoney'
import { convertCardTransaction } from '../../../converters'
import { RaiffAccount } from '../../../models'

// Source: Raiffeisen Online web DataService responses captured 2026-12-02 (requests sent without gridName, as the plugin does).
// Personal names, account, card and identity numbers are replaced with consistent public-safe values.
const account: RaiffAccount = {
  id: '265000000123456789RSD',
  type: AccountType.ccard,
  title: 'VISA GOLD REVOLVING',
  instrument: 'RSD',
  balance: 11.72,
  creditLimit: 234000,
  syncIds: ['265000000123456789', '405484******1234'],
  ProductCodeCore: '490'
}
const now = new Date('2026-12-02T23:00:00')

describe('convertCardTransaction', () => {
  it('converts a domestic purchase', () => {
    expect(convertCardTransaction({
      ID: -1,
      TransactionID: '##81#507723557561',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 941,
      InstallmentCurrencyCode: null,
      InstallmentCount: null,
      CurrencyCodeNumeric: 941,
      CurrencyCode: 'RSD',
      ProcessedDate: '2026-11-17T00:00:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 0,
      InstallmentCurrencyCodeNumeric: null,
      TransactionBeneficiary: 'GLOVOAPP SRB Beograd',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: 1580,
      InstallmentOrderNumber: null,
      SupplementaryMaskedPan: '405484******1234',
      AmountTotal: null,
      DebitAmount: 1580,
      PreviousBalance: null,
      Reference: '507723557561',
      OriginalCurrencyCode: 'RSD',
      SupplementaryCardNumber: 'RBS1000000000001',
      Description: 'GLOVOAPPSRBBeograd',
      Disputable: 100,
      ValueDate: '2026-11-16T00:00:00',
      TransactionType: 'POS',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)).toEqual({
      hold: false,
      date: new Date('2026-11-16T00:00:00'),
      movements: [
        {
          id: '##81#507723557561',
          account: { id: '265000000123456789RSD' },
          invoice: null,
          sum: -1580,
          fee: 0
        }
      ],
      merchant: {
        fullTitle: 'GLOVOAPP SRB Beograd',
        mcc: null,
        location: null
      },
      comment: null
    })
  })
  it('converts a foreign purchase listed in the original currency only', () => {
    expect(convertCardTransaction({
      ID: -1,
      TransactionID: '##81#472363254845',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 978,
      InstallmentCurrencyCode: null,
      InstallmentCount: null,
      CurrencyCodeNumeric: 978,
      CurrencyCode: 'EUR',
      ProcessedDate: '2026-06-05T00:00:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 0,
      InstallmentCurrencyCodeNumeric: null,
      TransactionBeneficiary: 'PASTICCERIA MARCHESI ITA MILANO',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: 38.6,
      InstallmentOrderNumber: null,
      SupplementaryMaskedPan: '405484******1234',
      AmountTotal: null,
      DebitAmount: 38.6,
      PreviousBalance: null,
      Reference: '472363254845',
      OriginalCurrencyCode: 'EUR',
      SupplementaryCardNumber: 'RBS1000000000001',
      Description: 'PASTICCERIAMARCHESIITAMILANO',
      Disputable: 102,
      ValueDate: '2026-06-04T00:00:00',
      TransactionType: 'POS',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)).toEqual({
      hold: false,
      date: new Date('2026-06-04T00:00:00'),
      movements: [
        {
          id: '##81#472363254845',
          account: { id: '265000000123456789RSD' },
          invoice: { sum: -38.6, instrument: 'EUR' },
          sum: null,
          fee: 0
        }
      ],
      merchant: {
        fullTitle: 'PASTICCERIA MARCHESI ITA MILANO',
        mcc: null,
        location: null
      },
      comment: null
    })
  })
  it('converts a billed installment of a purchase split by the bank', () => {
    expect(convertCardTransaction({
      ID: -1,
      TransactionID: '##81#475203542736',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 941,
      InstallmentCurrencyCode: 'RSD',
      InstallmentCount: 3,
      CurrencyCodeNumeric: 941,
      CurrencyCode: 'RSD',
      ProcessedDate: '2026-06-20T00:00:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 0,
      InstallmentCurrencyCodeNumeric: 941,
      TransactionBeneficiary: 'MANGO BG BW GALE SRB BEOGRAD',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: 8010,
      InstallmentOrderNumber: '1',
      SupplementaryMaskedPan: '405484******1234',
      AmountTotal: null,
      DebitAmount: 2670,
      PreviousBalance: null,
      Reference: '475203542736',
      OriginalCurrencyCode: 'RSD',
      SupplementaryCardNumber: 'RBS1000000000001',
      Description: 'MANGO BG BW GALE SRB BEOGRAD',
      Disputable: 102,
      ValueDate: '2026-06-25T00:00:00',
      TransactionType: 'POS',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)).toEqual({
      hold: false,
      date: new Date('2026-06-25T00:00:00'),
      movements: [
        {
          id: '##81#475203542736',
          account: { id: '265000000123456789RSD' },
          invoice: null,
          sum: -2670,
          fee: 0
        }
      ],
      merchant: {
        fullTitle: 'MANGO BG BW GALE SRB BEOGRAD',
        mcc: null,
        location: null
      },
      comment: 'Rata 1/3, kupovina 20.06.2026, ukupno 8010.00 RSD'
    })
  })
  it('skips an installment billed in the future, the card balance does not include it yet', () => {
    expect(convertCardTransaction({
      ID: -1,
      TransactionID: '##81#458347668690',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 978,
      InstallmentCurrencyCode: 'RSD',
      InstallmentCount: 12,
      CurrencyCodeNumeric: 941,
      CurrencyCode: 'RSD',
      ProcessedDate: '2026-04-01T19:29:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 0,
      InstallmentCurrencyCodeNumeric: 941,
      TransactionBeneficiary: 'Prizeotel Vienna City VIE AUT Wien',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: 283.5,
      InstallmentOrderNumber: '12',
      SupplementaryMaskedPan: '405484******1234',
      AmountTotal: null,
      DebitAmount: 2844.45,
      PreviousBalance: null,
      Reference: '458347668690',
      OriginalCurrencyCode: 'EUR',
      SupplementaryCardNumber: 'RBS1000000000001',
      Description: 'Prizeotel Vienna City VIE AUT Wien',
      Disputable: 102,
      ValueDate: '2027-03-25T00:00:00',
      TransactionType: 'POS',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)).toEqual(null)
  })
  it('converts a card insurance fee', () => {
    expect(convertCardTransaction({
      ID: -1,
      TransactionID: '##81#506815428315',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 941,
      InstallmentCurrencyCode: 'RSD',
      InstallmentCount: null,
      CurrencyCodeNumeric: 941,
      CurrencyCode: 'RSD',
      ProcessedDate: '2026-11-12T00:00:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 0,
      InstallmentCurrencyCodeNumeric: 941,
      TransactionBeneficiary: 'OSIGURANJE-PAKET1',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: 40,
      InstallmentOrderNumber: '*',
      SupplementaryMaskedPan: '405484******1234',
      AmountTotal: null,
      DebitAmount: 40,
      PreviousBalance: null,
      Reference: '506815428315',
      OriginalCurrencyCode: 'RSD',
      SupplementaryCardNumber: 'RBS1000000000001',
      Description: 'OSIGURANJE - PAKET 1',
      Disputable: 103,
      ValueDate: '2026-11-11T23:38:32',
      TransactionType: 'Other',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)).toEqual({
      hold: false,
      date: new Date('2026-11-11T23:38:32'),
      movements: [
        {
          id: '##81#506815428315',
          account: { id: '265000000123456789RSD' },
          invoice: null,
          sum: -40,
          fee: 0
        }
      ],
      merchant: {
        fullTitle: 'OSIGURANJE - PAKET 1',
        mcc: null,
        location: null
      },
      comment: null
    })
  })
  it('converts an internal credit', () => {
    expect(convertCardTransaction({
      ID: -1,
      TransactionID: '1164260234524118#2##',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 941,
      InstallmentCurrencyCode: null,
      InstallmentCount: null,
      CurrencyCodeNumeric: 941,
      CurrencyCode: 'RSD',
      ProcessedDate: '2026-01-23T00:00:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 524.8,
      InstallmentCurrencyCodeNumeric: null,
      TransactionBeneficiary: 'Interni nalozi',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: null,
      InstallmentOrderNumber: null,
      SupplementaryMaskedPan: null,
      AmountTotal: null,
      DebitAmount: 0,
      PreviousBalance: null,
      Reference: '1164260234524118',
      OriginalCurrencyCode: 'RSD',
      SupplementaryCardNumber: null,
      Description: 'Interni nalozi',
      Disputable: 103,
      ValueDate: '2026-01-23T00:00:00',
      TransactionType: 'Income',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)).toEqual({
      hold: false,
      date: new Date('2026-01-23T00:00:00'),
      movements: [
        {
          id: '1164260234524118#2##',
          account: { id: '265000000123456789RSD' },
          invoice: null,
          sum: 524.8,
          fee: 0
        }
      ],
      merchant: null,
      comment: 'Interni nalozi'
    })
  })
})
