import { AccountType, ExtendedTransaction } from '../../../../../types/zenmoney'
import { adjustTransactions } from '../../../../../common/transactionGroupHandler'
import { convertCardTransaction, convertTransaction } from '../../../converters'
import { RaiffAccount } from '../../../models'

// Source: Raiffeisen Online web DataService responses captured 2026-12-02 (requests sent without gridName, as the plugin does).
// Personal names, account, card and identity numbers are replaced with consistent public-safe values.
// The current account side comes from GetTransactionalAccountTurnover of the same session, without getAllTransactionalDetails.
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

describe('credit card repayment', () => {
  it('merges the current account debit and the credit card credit into one transfer', () => {
    const currentAccountSide = convertTransaction({
      CurrencyCode: 'RSD',
      ID: -1,
      TransactionID: '1829263364255477#1#9#5829263364255428',
      ProcessedDate: '2026-12-02T00:00:00',
      CurrentBalance: 274872.37,
      CurrencyCodeNumeric: 941,
      ChequeCardNumber: null,
      fwStatus: 1,
      ClientDescription: 'Dinarsko knjigovodstvo',
      ToDate: '2026-12-02T00:00:00',
      CreditAmount: 0,
      TransactionBeneficiary: 'Uplata za potrošnju po kreditnoj kartici',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      BeneficiaryAccount: null,
      IBANNumber: null,
      ClientAddress: 'BULEVAR KRALJA ALEKSANDRA 1',
      SocialIdentityNumber: '0101990710000',
      DebitAmount: 9100,
      PreviousBalance: 230340.01,
      Reference: '5829263364255428',
      AccountNumber: '265000000987654321',
      SalesAgreementNumber: null,
      FromDate: '2026-09-02T00:00:00',
      Description: 'Uplata za potrošnju po kreditnoj kartici',
      ClientLocality: '11000 BEOGRAD',
      Note: 'Zaduženje (IPP),prenos na Rn: 265181032000000151-Raiffeisen banka a.d. Beograd',
      ValueDate: '2026-12-02T18:41:44',
      ComplaintNumber: '1829263364255477000001',
      TransactionType: 'IzmCard',
      IsInvestOrder: false,
      ProductCodeCore: 33,
      AmountTotal: 274872.37,
      ClientName: 'PETAR PETROVIC',
      fwType: 'aoRetailAccountTurnoverPreview'
    })
    const cardSide = convertCardTransaction({
      ID: -1,
      TransactionID: '1829263364255450#2##',
      CardID: 'RBS1000000000001',
      OriginalCurrencyCodeNumeric: 941,
      InstallmentCurrencyCode: null,
      InstallmentCount: null,
      CurrencyCodeNumeric: 941,
      CurrencyCode: 'RSD',
      ProcessedDate: '2026-12-02T00:00:00',
      fwStatus: 0,
      MaskedPan: '405484******1234',
      CreditAmount: 9100,
      InstallmentCurrencyCodeNumeric: null,
      TransactionBeneficiary: 'Plaćanje na račun banke za komitenta',
      fwNamespace: 'SagaBG.SeP.RetailOutput',
      OriginalCurrencyAmount: null,
      InstallmentOrderNumber: null,
      SupplementaryMaskedPan: null,
      AmountTotal: null,
      DebitAmount: 0,
      PreviousBalance: null,
      Reference: '1829263364255450',
      OriginalCurrencyCode: 'RSD',
      SupplementaryCardNumber: null,
      Description: 'Plaćanje na račun banke za komitenta',
      Disputable: 103,
      ValueDate: '2026-12-02T18:41:44',
      TransactionType: 'Income',
      BeneficiaryAccount: null,
      CurrentBalance: null,
      CustomName: null,
      fwType: 'aoCardTurnoverPreviewApi'
    }, account, now)

    expect(currentAccountSide).toEqual({
      hold: false,
      date: new Date('2026-12-02T00:00:00'),
      movements: [
        {
          id: '1829263364255477#1#9#5829263364255428',
          account: { id: '265000000987654321RSD' },
          invoice: null,
          sum: -9100,
          fee: 0
        }
      ],
      merchant: {
        fullTitle: 'Uplata za potrošnju po kreditnoj kartici',
        mcc: null,
        location: null
      },
      comment: null,
      groupKeys: ['2026-12-02_9100.00_RSD']
    })
    expect(cardSide).toEqual({
      hold: false,
      date: new Date('2026-12-02T18:41:44'),
      movements: [
        {
          id: '1829263364255450#2##',
          account: { id: '265000000123456789RSD' },
          invoice: null,
          sum: 9100,
          fee: 0
        }
      ],
      merchant: null,
      comment: null,
      groupKeys: ['2026-12-02_9100.00_RSD']
    })
    expect(adjustTransactions({ transactions: [currentAccountSide, cardSide as ExtendedTransaction] })).toEqual([
      {
        hold: false,
        date: new Date('2026-12-02T00:00:00'),
        movements: [
          {
            id: '1829263364255477#1#9#5829263364255428',
            account: { id: '265000000987654321RSD' },
            invoice: null,
            sum: -9100,
            fee: 0
          },
          {
            id: '1829263364255450#2##',
            account: { id: '265000000123456789RSD' },
            invoice: null,
            sum: 9100,
            fee: 0
          }
        ],
        merchant: null,
        comment: null
      }
    ])
  })
})
