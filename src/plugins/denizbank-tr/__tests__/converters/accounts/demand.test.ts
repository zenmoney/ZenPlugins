import { AccountType } from '../../../../../types/zenmoney'
import { AccountInfo } from '../../../api'
import { convertAccounts, LinkedCard } from '../../../converters'

// Source: the `accounts` and `cards` answers of a stored sync report of 17 Nov 2026, which returned these four
// accounts and two debit cards, a card and its virtual card. A stored report masks the raw values, so the accounts
// and the cards carry the fields the conversion reads with the values of the returned accounts. Account ids, IBANs,
// account numbers, card numbers and customer names are replaced with public-safe values of the same length; the
// trailing spaces of two names, the instruments, the balances and the order of the accounts and of the cards are as
// observed. The report does not show which account a card uses: the `account` of both cards is the `number` of the
// account that carries the card purchases of this customer, because the web client links a card to the account
// whose `number` equals the `account` of the card.
describe('demand deposit accounts', () => {
  it('converts an account with linked cards into a card account and the other accounts into current accounts', () => {
    const accounts: AccountInfo[] = [
      {
        id: 'TRY-ACCOUNT-WITH-CARDS-00000000000000000000',
        iban: 'TR000000000000000000000001',
        number: '00001-1000001-001',
        name: 'JORDAN TAYLOR',
        currency: 'TRY',
        balance: 11899.71,
        available: 11899.71
      },
      {
        id: 'TRY-ACCOUNT-0000000000000000000000000000000',
        iban: 'TR000000000000000000000005',
        number: '00001-1000001-005',
        name: 'JORDAN TAYLOR ',
        currency: 'TRY',
        balance: 0,
        available: 0
      },
      {
        id: 'USD-ACCOUNT-0000000000000000000000000000000',
        iban: 'TR000000000000000000000004',
        number: '00001-1000001-004',
        name: 'Jordan Taylor ',
        currency: 'USD',
        balance: 0,
        available: 0
      },
      {
        id: 'RUB-ACCOUNT-0000000000000000000000000000000',
        iban: 'TR000000000000000000000002',
        number: '00001-1000001-002',
        name: 'Jordan Taylor',
        currency: 'RUB',
        balance: 0,
        available: 0
      }
    ]
    const cards: LinkedCard[] = [
      { account: '00001-1000001-001', maskedCardNumber: '5295 45** **** 9753' },
      { account: '00001-1000001-001', maskedCardNumber: '5295 45** **** 8927' }
    ]

    expect(convertAccounts(accounts, cards)).toEqual([
      {
        id: 'TRY-ACCOUNT-WITH-CARDS-00000000000000000000',
        type: AccountType.ccard,
        title: 'JORDAN TAYLOR',
        instrument: 'TRY',
        balance: 11899.71,
        available: 11899.71,
        creditLimit: 0,
        syncIds: ['TR000000000000000000000001', '5295 45** **** 8927', '5295 45** **** 9753']
      },
      {
        id: 'TRY-ACCOUNT-0000000000000000000000000000000',
        type: AccountType.checking,
        title: 'JORDAN TAYLOR',
        instrument: 'TRY',
        balance: 0,
        available: 0,
        creditLimit: 0,
        syncIds: ['TR000000000000000000000005']
      },
      {
        id: 'USD-ACCOUNT-0000000000000000000000000000000',
        type: AccountType.checking,
        title: 'Jordan Taylor',
        instrument: 'USD',
        balance: 0,
        available: 0,
        creditLimit: 0,
        syncIds: ['TR000000000000000000000004']
      },
      {
        id: 'RUB-ACCOUNT-0000000000000000000000000000000',
        type: AccountType.checking,
        title: 'Jordan Taylor',
        instrument: 'RUB',
        balance: 0,
        available: 0,
        creditLimit: 0,
        syncIds: ['TR000000000000000000000002']
      }
    ])
  })
})
