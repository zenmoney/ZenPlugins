import { convertAccounts } from '../../../converters'
import { AccountType } from '../../../../../types/zenmoney'

// /account/accounts of 2026-12-13, items 2 and 3, anonymized; see ../../fixtures/provenance.md.
// Card **** 3333 is a multicurrency card (isMulti in /cards/cards) that was linked to the USD account at that moment.
describe('current account with cards', () => {
  it('adds the masked numbers of the linked cards to the account and fetches the account history', () => {
    const accounts = [
      {
        id: 2,
        accountName: 'Текущий счет USD',
        accountCurrency: 'USD',
        accountAmount: 24986.79,
        accountNumber: '3014100AB1003',
        accountPrefix: '3014',
        accountSuffix: '003',
        bankDepartment: '99500',
        bankCode: '226',
        iban: 'BY89BELB3014100AB10030226000',
        ibanReadable: 'BY89 BELB 3014 100A B100 3022 6000',
        rate: 0.001,
        equivalents: [
          {
            equivalentCurrency: 'BYN',
            equivalentAmount: 75335.17
          },
          {
            equivalentCurrency: 'EUR',
            equivalentAmount: 22510.62
          }
        ],
        cards: [
          {
            id: 1,
            extraRsTech: '100000010',
            extraRsRelated: '100000011',
            iban: 'BY89BELB3014100AB10030226000',
            ibanReadable: null,
            cardNumber: '**** 1111',
            cardCurrency: 'USD',
            firstName: null,
            lastName: null,
            cardExpiry: '07/27',
            productCode: 'PrvDbAAA027VIRT_TMC',
            status: {
              statusCode: '00',
              cardStatus: 'Активна',
              color: '',
              isDisplay: false,
              state: 'active'
            },
            cardName: 'Виртуальная БЕЛКАРТ',
            cardType: 'Виртуальная БЕЛКАРТ',
            backgroundColorFrom: '#479085',
            backgroundColorTo: '#494891',
            cardBalance: 24986.79,
            equivalents: [
              {
                equivalentCurrency: 'BYN',
                equivalentAmount: 75335.17
              },
              {
                equivalentCurrency: 'EUR',
                equivalentAmount: 22510.62
              }
            ],
            RBSNumber: '3014100AB10030226',
            pictureID: 'BELKART_VIRT',
            pictureURL: '/remote/cards/BELKART_VIRT.png'
          },
          {
            id: 2,
            extraRsTech: '100000030',
            extraRsRelated: '100000031',
            iban: 'BY89BELB3014100AB10030226000',
            ibanReadable: null,
            cardNumber: '**** 3333',
            cardCurrency: 'USD',
            firstName: null,
            lastName: null,
            cardExpiry: '02/31',
            productCode: 'PrvDbAAA050PSPROSTO_TMC',
            status: {
              statusCode: '00',
              cardStatus: 'Активна',
              color: '',
              isDisplay: false,
              state: 'active'
            },
            cardName: 'Белкарт Премиум',
            cardType: 'Белкарт Премиум',
            backgroundColorFrom: '#A0A5AA',
            backgroundColorTo: '#878E96',
            cardBalance: 24986.79,
            equivalents: [
              {
                equivalentCurrency: 'BYN',
                equivalentAmount: 75335.17
              },
              {
                equivalentCurrency: 'EUR',
                equivalentAmount: 22510.62
              }
            ],
            RBSNumber: '3014100AB10030226',
            pictureID: 'BELKART-YELLOW',
            pictureURL: '/remote/cards/BELKART-YELLOW.png'
          }
        ],
        accountType: 'CB',
        accountABANAS: '0226-100AB1-003',
        defaultAccount: false,
        isOverDraft: false
      },
      {
        id: 3,
        accountName: 'Текущий счет EUR',
        accountCurrency: 'EUR',
        accountAmount: 5091.35,
        accountNumber: '3014100AB1004',
        accountPrefix: '3014',
        accountSuffix: '004',
        bankDepartment: '99500',
        bankCode: '226',
        iban: 'BY74BELB3014100AB10040226000',
        ibanReadable: 'BY74 BELB 3014 100A B100 4022 6000',
        rate: 0.001,
        equivalents: [
          {
            equivalentCurrency: 'BYN',
            equivalentAmount: 16572.34
          },
          {
            equivalentCurrency: 'USD',
            equivalentAmount: 5447.74
          }
        ],
        cards: [
          {
            id: 1,
            extraRsTech: '100000020',
            extraRsRelated: '100000021',
            iban: 'BY74BELB3014100AB10040226000',
            ibanReadable: null,
            cardNumber: '**** 2222',
            cardCurrency: 'EUR',
            firstName: null,
            lastName: null,
            cardExpiry: '07/27',
            productCode: 'PrvDbAAA027VIRT_TMC',
            status: {
              statusCode: '00',
              cardStatus: 'Активна',
              color: '',
              isDisplay: false,
              state: 'active'
            },
            cardName: 'Виртуальная БЕЛКАРТ',
            cardType: 'Виртуальная БЕЛКАРТ',
            backgroundColorFrom: '#479085',
            backgroundColorTo: '#494891',
            cardBalance: 5091.35,
            equivalents: [
              {
                equivalentCurrency: 'BYN',
                equivalentAmount: 16572.34
              },
              {
                equivalentCurrency: 'USD',
                equivalentAmount: 5447.74
              }
            ],
            RBSNumber: '3014100AB10040226',
            pictureID: 'BELKART_VIRT',
            pictureURL: '/remote/cards/BELKART_VIRT.png'
          }
        ],
        accountType: 'CB',
        accountABANAS: '0226-100AB1-004',
        defaultAccount: false,
        isOverDraft: false
      }
    ]

    expect(convertAccounts(accounts, [])).toEqual([
      {
        account: {
          id: 'BY89BELB3014100AB10030226000',
          type: AccountType.ccard,
          title: 'Текущий счет USD',
          instrument: 'USD',
          syncIds: ['BY89BELB3014100AB10030226000', '**** 1111', '**** 3333'],
          balance: 24986.79
        },
        fetchParams: { iban: 'BY89BELB3014100AB10030226000' }
      },
      {
        account: {
          id: 'BY74BELB3014100AB10040226000',
          type: AccountType.ccard,
          title: 'Текущий счет EUR',
          instrument: 'EUR',
          syncIds: ['BY74BELB3014100AB10040226000', '**** 2222'],
          balance: 5091.35
        },
        fetchParams: { iban: 'BY74BELB3014100AB10040226000' }
      }
    ])
  })
})
