import { AccountType } from '../../../../../types/zenmoney'
import { convertCardTransaction, convertCardTransactions } from '../../../converters'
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
    }, account)).toEqual({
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
    }, account)).toEqual({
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
    }, account)).toEqual({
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
    }, account)).toEqual({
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

describe('convertCardTransactions', () => {
  it('imports a purchase split into installments once with the full price and the purchase date', () => {
    expect(convertCardTransactions([
      {
        ID: -1,
        TransactionID: '##81#475203542744',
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
        InstallmentOrderNumber: '3',
        SupplementaryMaskedPan: '405484******1234',
        AmountTotal: null,
        DebitAmount: 2670,
        PreviousBalance: null,
        Reference: '475203542744',
        OriginalCurrencyCode: 'RSD',
        SupplementaryCardNumber: 'RBS1000000000001',
        Description: 'MANGO BG BW GALE SRB BEOGRAD',
        Disputable: 102,
        ValueDate: '2026-08-25T00:00:00',
        TransactionType: 'POS',
        BeneficiaryAccount: null,
        CurrentBalance: null,
        CustomName: null,
        fwType: 'aoCardTurnoverPreviewApi'
      },
      {
        ID: -1,
        TransactionID: '##81#475203542741',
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
        InstallmentOrderNumber: '2',
        SupplementaryMaskedPan: '405484******1234',
        AmountTotal: null,
        DebitAmount: 2670,
        PreviousBalance: null,
        Reference: '475203542741',
        OriginalCurrencyCode: 'RSD',
        SupplementaryCardNumber: 'RBS1000000000001',
        Description: 'MANGO BG BW GALE SRB BEOGRAD',
        Disputable: 102,
        ValueDate: '2026-07-25T00:00:00',
        TransactionType: 'POS',
        BeneficiaryAccount: null,
        CurrentBalance: null,
        CustomName: null,
        fwType: 'aoCardTurnoverPreviewApi'
      },
      {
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
      }
    ], account)).toEqual([
      {
        hold: false,
        date: new Date('2026-06-20T00:00:00'),
        movements: [
          {
            id: '##81#475203542736',
            account: { id: '265000000123456789RSD' },
            invoice: null,
            sum: -8010,
            fee: 0
          }
        ],
        merchant: {
          fullTitle: 'MANGO BG BW GALE SRB BEOGRAD',
          mcc: null,
          location: null
        },
        comment: 'Broj rata: 3'
      }
    ])
  })
  it('sums installments of a foreign purchase and keeps its original price', () => {
    expect(convertCardTransactions([
      {
        ID: -1,
        TransactionID: '##81#447684942330',
        CardID: 'RBS1000000000001',
        OriginalCurrencyCodeNumeric: 978,
        InstallmentCurrencyCode: 'RSD',
        InstallmentCount: 3,
        CurrencyCodeNumeric: 941,
        CurrencyCode: 'RSD',
        ProcessedDate: '2026-02-06T00:00:00',
        fwStatus: 0,
        MaskedPan: '405484******1234',
        CreditAmount: 0,
        InstallmentCurrencyCodeNumeric: 941,
        TransactionBeneficiary: 'Hotel at Booking.com NLD Amsterdam',
        fwNamespace: 'SagaBG.SeP.RetailOutput',
        OriginalCurrencyAmount: 56.55,
        InstallmentOrderNumber: '3',
        SupplementaryMaskedPan: '405484******1234',
        AmountTotal: null,
        DebitAmount: 2269.14,
        PreviousBalance: null,
        Reference: '447684942330',
        OriginalCurrencyCode: 'EUR',
        SupplementaryCardNumber: 'RBS1000000000001',
        Description: 'Hotel at Booking.com NLD Amsterdam',
        Disputable: 102,
        ValueDate: '2026-04-25T00:00:00',
        TransactionType: 'POS',
        BeneficiaryAccount: null,
        CurrentBalance: null,
        CustomName: null,
        fwType: 'aoCardTurnoverPreviewApi'
      },
      {
        ID: -1,
        TransactionID: '##81#447684942325',
        CardID: 'RBS1000000000001',
        OriginalCurrencyCodeNumeric: 978,
        InstallmentCurrencyCode: 'RSD',
        InstallmentCount: 3,
        CurrencyCodeNumeric: 941,
        CurrencyCode: 'RSD',
        ProcessedDate: '2026-02-06T00:00:00',
        fwStatus: 0,
        MaskedPan: '405484******1234',
        CreditAmount: 0,
        InstallmentCurrencyCodeNumeric: 941,
        TransactionBeneficiary: 'Hotel at Booking.com NLD Amsterdam',
        fwNamespace: 'SagaBG.SeP.RetailOutput',
        OriginalCurrencyAmount: 56.55,
        InstallmentOrderNumber: '2',
        SupplementaryMaskedPan: '405484******1234',
        AmountTotal: null,
        DebitAmount: 2269.15,
        PreviousBalance: null,
        Reference: '447684942325',
        OriginalCurrencyCode: 'EUR',
        SupplementaryCardNumber: 'RBS1000000000001',
        Description: 'Hotel at Booking.com NLD Amsterdam',
        Disputable: 102,
        ValueDate: '2026-03-25T00:00:00',
        TransactionType: 'POS',
        BeneficiaryAccount: null,
        CurrentBalance: null,
        CustomName: null,
        fwType: 'aoCardTurnoverPreviewApi'
      },
      {
        ID: -1,
        TransactionID: '##81#447684942312',
        CardID: 'RBS1000000000001',
        OriginalCurrencyCodeNumeric: 978,
        InstallmentCurrencyCode: 'RSD',
        InstallmentCount: 3,
        CurrencyCodeNumeric: 941,
        CurrencyCode: 'RSD',
        ProcessedDate: '2026-02-06T00:00:00',
        fwStatus: 0,
        MaskedPan: '405484******1234',
        CreditAmount: 0,
        InstallmentCurrencyCodeNumeric: 941,
        TransactionBeneficiary: 'Hotel at Booking.com NLD Amsterdam',
        fwNamespace: 'SagaBG.SeP.RetailOutput',
        OriginalCurrencyAmount: 56.55,
        InstallmentOrderNumber: '1',
        SupplementaryMaskedPan: '405484******1234',
        AmountTotal: null,
        DebitAmount: 2269.15,
        PreviousBalance: null,
        Reference: '447684942312',
        OriginalCurrencyCode: 'EUR',
        SupplementaryCardNumber: 'RBS1000000000001',
        Description: 'Hotel at Booking.com NLD Amsterdam',
        Disputable: 102,
        ValueDate: '2026-02-25T00:00:00',
        TransactionType: 'POS',
        BeneficiaryAccount: null,
        CurrentBalance: null,
        CustomName: null,
        fwType: 'aoCardTurnoverPreviewApi'
      }
    ], account)).toEqual([
      {
        hold: false,
        date: new Date('2026-02-06T00:00:00'),
        movements: [
          {
            id: '##81#447684942312',
            account: { id: '265000000123456789RSD' },
            invoice: { sum: -56.55, instrument: 'EUR' },
            sum: -6807.44,
            fee: 0
          }
        ],
        merchant: {
          fullTitle: 'Hotel at Booking.com NLD Amsterdam',
          mcc: null,
          location: null
        },
        comment: 'Broj rata: 3'
      }
    ])
  })
  it('skips an installment of a purchase made before the requested period', () => {
    expect(convertCardTransactions([
      {
        ID: -1,
        TransactionID: '##81#457587115852',
        CardID: 'RBS1000000000001',
        OriginalCurrencyCodeNumeric: 978,
        InstallmentCurrencyCode: 'RSD',
        InstallmentCount: 6,
        CurrencyCodeNumeric: 941,
        CurrencyCode: 'RSD',
        ProcessedDate: '2026-03-28T00:00:00',
        fwStatus: 0,
        MaskedPan: '405484******1234',
        CreditAmount: 0,
        InstallmentCurrencyCodeNumeric: 941,
        TransactionBeneficiary: 'BKG*HOTEL AT BOOKING.C NLD (888)850-3958',
        fwNamespace: 'SagaBG.SeP.RetailOutput',
        OriginalCurrencyAmount: 135.66,
        InstallmentOrderNumber: '6',
        SupplementaryMaskedPan: '405484******1234',
        AmountTotal: null,
        DebitAmount: 2723.01,
        PreviousBalance: null,
        Reference: '457587115852',
        OriginalCurrencyCode: 'EUR',
        SupplementaryCardNumber: 'RBS1000000000001',
        Description: 'BKG*HOTEL AT BOOKING.C NLD (888)850-3958',
        Disputable: 102,
        ValueDate: '2026-09-25T00:00:00',
        TransactionType: 'POS',
        BeneficiaryAccount: null,
        CurrentBalance: null,
        CustomName: null,
        fwType: 'aoCardTurnoverPreviewApi'
      }
    ], account)).toEqual([])
  })
})
