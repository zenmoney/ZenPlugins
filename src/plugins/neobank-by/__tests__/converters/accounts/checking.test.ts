import { AccountType } from '../../../../../types/zenmoney'
import { convertAccounts } from '../../../converters'

// Complete current account record of products/getUserAccountsOverview and its products/getAccountsBalances entry,
// anonymized; see fixtures/provenance.md.
describe('current accounts', () => {
  it('converts a current account with its personalized name', () => {
    const overview = {
      errorInfo: { error: '0', errorText: 'Успешно' },
      overviewResponse: {
        status: { totalStatus: 0 },
        currentAccount: [
          {
            internalAccountId: '200033333333',
            currency: '933',
            openDate: 1755637200000,
            accountNumber: 'BY59AEBK30143333333333333333',
            productCode: '2000',
            productName: 'BYN Текущий счет ( с 01/05/2017)',
            balanceAmount: 0,
            contractId: '10000003',
            interestRate: 0.000001,
            accountStatus: 'OPEN',
            rkcCode: '500',
            rkcName: 'Операционное подразделение Головного банка',
            accountType: '5',
            personalizedName: 'BYN Текущий счет',
            ibanNum: 'BY30AEBK3014R030033333333333',
            payment: '0',
            canSell: false,
            canCloseSameCurrency: false,
            canCloseOtherCurrency: false,
            canClose: false,
            canRefill: true,
            canRefillSameCurrency: false,
            canRefillOtherCurrency: false,
            canAddSmp: true,
            canEditSmp: false,
            canDeleteSmp: true,
            canTransferMoneySmp: true
          }
        ]
      }
    }
    const balances = {
      errorInfo: { error: '0', errorText: 'Успешно' },
      balances: [{ amount: 0, available: 0, internalAccountId: '200033333333' }]
    }

    expect(convertAccounts(overview, balances)).toEqual([{
      account: {
        id: '200033333333',
        type: AccountType.checking,
        title: 'BYN Текущий счет',
        instrument: 'BYN',
        syncIds: ['BY30AEBK3014R030033333333333'],
        balance: 0
      },
      fetchParams: { kind: 'current', internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }
    }])
  })
})
