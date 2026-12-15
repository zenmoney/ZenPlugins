import { convertAccounts } from '../../../converters'
import { AccountType } from '../../../../../types/zenmoney'

// /deposit/deposit of 2026-12-13, anonymized; see ../../fixtures/provenance.md.
// A demand deposit has no term (finishDate 2099-01-01, depositTerm 0) and is imported as a savings account.
describe('demand deposit', () => {
  it('converts the deposit to a savings account with its own history source', () => {
    const deposits = [
      {
        id: 1,
        dealType: 'ВИЗ',
        dealCode: 'VF021226-0001',
        iban: 'BY51BELB3404100AB10020226000',
        ibanReadable: 'BY51 BELB 3404 100A B100 2022 6000',
        ibanInterest: 'BY44BELB90450000000000226000',
        currentSum: 200,
        interestCurrentForecast: 0,
        interestForecastTotal: 0,
        alreadyPaid: 0,
        closeOpportunity: false,
        currency: 'USD',
        depositCapitalize: true,
        nextInterestDate: '2027-01-04',
        isEnd: false,
        finishDate: '2099-01-01',
        interestDate: '2027-01-04',
        isOnline: true,
        rate: 0.001,
        depositName: 'Зручны анл@йн',
        openDate: '2026-12-02',
        depositTerm: 0,
        depositTermType: 'до востребования',
        withdrawOpportunity: true,
        replenishOpportunity: true,
        depositType: 'До востребования',
        avlAmount: 200
      }
    ]

    expect(convertAccounts([], deposits)).toEqual([
      {
        account: {
          id: 'BY51BELB3404100AB10020226000',
          type: AccountType.checking,
          title: 'Зручны анл@йн',
          instrument: 'USD',
          syncIds: ['BY51BELB3404100AB10020226000'],
          savings: true,
          balance: 200
        },
        fetchParams: { iban: 'BY51BELB3404100AB10020226000' }
      }
    ])
  })
})
