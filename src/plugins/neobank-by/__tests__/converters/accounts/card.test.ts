import { AccountType } from '../../../../../types/zenmoney'
import { convertAccounts } from '../../../converters'

// Complete card account records of products/getUserAccountsOverview and their products/getAccountsBalances entries,
// anonymized; see fixtures/provenance.md. The current account of the same overview is in checking.test.ts.
describe('card accounts', () => {
  // The USD account has no `cards` field: its card has expired, but the account keeps its balance and statement.
  // Card account records carry no balance; the balance comes from products/getAccountsBalances.
  it('converts a card account with its card and a card account without cards', () => {
    const overview = {
      errorInfo: { error: '0', errorText: 'Успешно' },
      overviewResponse: {
        status: { totalStatus: 0 },
        cardAccount: [
          {
            internalAccountId: '3021111111111',
            currency: '840',
            openDate: 1698354000000,
            accountNumber: 'BY56AEBK30141111111111111111',
            cardAccountNumber: '1126111111111111111111111',
            productCode: '400028',
            productName: 'Дебетовые БПК, USD  SV',
            contractId: '10000001',
            interestRate: 0.01,
            accountStatus: 'OPEN',
            bankCode: '288',
            rkcCode: '500',
            rkcName: 'Операционное подразделение Головного банка',
            accountType: '1',
            ibanNum: 'BY66AEBK3014R030011111111111',
            canSell: false,
            canCloseSameCurrency: false,
            canCloseOtherCurrency: false,
            canClose: false,
            canRefill: true,
            canRefillSameCurrency: false,
            canRefillOtherCurrency: false,
            canSetMainPayErip: true
          },
          {
            internalAccountId: '4002222222222',
            currency: '933',
            openDate: 1755637200000,
            accountNumber: 'BY29AEBK30142222222222222222',
            cardAccountNumber: '1126222222222222222222222',
            productCode: '400022',
            productName: 'Visa Virtuon, BYN  SV',
            contractId: '10000002',
            interestRate: 0.01,
            accountStatus: 'OPEN',
            cards: [
              {
                cardNumberMasked: '4*** **** **** 1234',
                cardHash: 'FixtureCardHash2FixtureCardHash2FixtureCardHash2FixtureCardHash2FixtureCardHash2xxxxxx',
                extraRs: '100000000002',
                cardType: {
                  value: 10,
                  name: 'Visa VIRTUON',
                  imageUri: 'https://media.neobank.by/public/cards/Virtuon_new.png',
                  paySysImageUri: 'https://alseda.by/media/public/icVisa.png',
                  textColor: 'ffffffff',
                  paySystemName: 'VISA'
                },
                cardStatus: 'OPEN',
                expireDate: 1851282000000,
                owner: 'IVAN IVANOU',
                tariffName: 'Дебетовая, Visa Virtuon, BYN SV',
                smsNotification: false,
                canActivateSmsNotification: true,
                enabled3DSecure: false,
                displayOnMain: 1,
                orderIndex: 0,
                balance: 0,
                payment: '1',
                currency: '933',
                numberDaysBeforeCardExpiry: 627,
                mcCard: false,
                canChange3D: true,
                cardDepartmentName: 'Головной банк',
                cardDepartmentAddress: 'г. Минск;ул. В.Хоружей 20',
                retailCardId: 30000002,
                applePaySupported: false,
                eripCardDetails: '4002222222222/1234',
                inAppCardDesign: 4,
                mainPaymentSource: true
              }
            ],
            bankCode: '288',
            rkcCode: '500',
            rkcName: 'Операционное подразделение Головного банка',
            accountType: '1',
            ibanNum: 'BY50AEBK3014R030022222222222',
            canSell: false,
            canCloseSameCurrency: false,
            canCloseOtherCurrency: false,
            canClose: false,
            canRefill: true,
            canRefillSameCurrency: false,
            canRefillOtherCurrency: false,
            canSetMainPayErip: true
          }
        ]
      }
    }
    const balances = {
      errorInfo: { error: '0', errorText: 'Успешно' },
      balances: [
        { amount: 0, available: 0, internalAccountId: '3021111111111' },
        { amount: 0, available: 0, internalAccountId: '4002222222222' }
      ]
    }

    expect(convertAccounts(overview, balances)).toEqual([
      {
        account: {
          id: '3021111111111',
          type: AccountType.ccard,
          title: 'Дебетовые БПК, USD SV',
          instrument: 'USD',
          syncIds: ['BY66AEBK3014R030011111111111'],
          balance: 0
        },
        fetchParams: { kind: 'card', internalAccountId: '3021111111111', currencyCode: '840', accountType: '1' }
      },
      {
        account: {
          id: '4002222222222',
          type: AccountType.ccard,
          title: 'Visa Virtuon, BYN SV',
          instrument: 'BYN',
          syncIds: ['BY50AEBK3014R030022222222222', '4***********1234'],
          balance: 0
        },
        fetchParams: { kind: 'card', internalAccountId: '4002222222222', currencyCode: '933', accountType: '1' }
      }
    ])
  })
})
