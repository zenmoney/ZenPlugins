import { convertAccounts } from '../../../converters'
import { AccountType } from '../../../../../types/zenmoney'

// /account/accounts of 2026-12-13, item 1, anonymized; see ../../fixtures/provenance.md.
describe('current account without cards', () => {
  it('converts a known zero balance', () => {
    const accounts = [
      {
        id: 1,
        accountName: 'Текущий счет BYN',
        accountCurrency: 'BYN',
        accountAmount: 0,
        accountNumber: '3014100AB1001',
        accountPrefix: '3014',
        accountSuffix: '001',
        bankDepartment: '99500',
        bankCode: '226',
        iban: 'BY22BELB3014100AB10010226000',
        ibanReadable: 'BY22 BELB 3014 100A B100 1022 6000',
        rate: 0.01,
        equivalents: [
          {
            equivalentCurrency: 'USD',
            equivalentAmount: 0
          },
          {
            equivalentCurrency: 'EUR',
            equivalentAmount: 0
          }
        ],
        cards: [],
        accountType: 'CE',
        accountABANAS: '0226-100AB1-001',
        defaultAccount: true,
        isOverDraft: false
      }
    ]

    expect(convertAccounts(accounts, [])).toEqual([
      {
        account: {
          id: 'BY22BELB3014100AB10010226000',
          type: AccountType.checking,
          title: 'Текущий счет BYN',
          instrument: 'BYN',
          syncIds: ['BY22BELB3014100AB10010226000'],
          balance: 0
        },
        fetchParams: { iban: 'BY22BELB3014100AB10010226000' }
      }
    ])
  })
})
