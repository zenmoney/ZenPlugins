import { AccountType } from '../../../../../types/zenmoney'
import { addDebitCardSyncIds } from '../../../converters'
import { CardBalanceResponse, RaiffAccount } from '../../../models'

function makeAccount (id: string, instrument: string): RaiffAccount {
  return {
    id,
    type: AccountType.ccard,
    title: id,
    instrument,
    balance: 0,
    creditLimit: 0,
    syncIds: [id],
    ProductCodeCore: '33'
  }
}

function makeBalance (accountNumber: string, currencyCode: string, maskedPan: string): CardBalanceResponse {
  return {
    CardID: 'RBS1000000000002',
    CardType: 'VSP',
    TypeDescription: 'VISA PLATINUM DEBIT',
    ProductCodeCore: '33',
    AccountNumber: accountNumber,
    CurrencyCode: currencyCode,
    MaskedPan: maskedPan,
    Balance: 0,
    AvailableBalance: 0,
    OverdraftAmount: 0
  }
}

describe('addDebitCardSyncIds', () => {
  it('adds the debit card number to every account the card is linked to', () => {
    const accounts = [
      makeAccount('265000000000000049RSD', 'RSD'),
      makeAccount('265050000000000035EUR', 'EUR'),
      makeAccount('265050000000000035USD', 'USD'),
      makeAccount('265000000000000077RSD', 'RSD')
    ]
    addDebitCardSyncIds(accounts, [
      makeBalance('265000000000000049', 'RSD', '467912******1234'),
      makeBalance('265050000000000035', 'USD', '467912******1234'),
      makeBalance('265050000000000035', 'EUR', '467912******1234')
    ])
    addDebitCardSyncIds(accounts, [
      makeBalance('265000000000000049', 'RSD', '989115******5678'),
      makeBalance('265000000000000049', 'RSD', '989115******5678')
    ])

    expect(accounts.map(account => account.syncIds)).toEqual([
      ['265000000000000049RSD', '467912******1234', '989115******5678'],
      ['265050000000000035EUR', '467912******1234'],
      ['265050000000000035USD', '467912******1234'],
      ['265000000000000077RSD']
    ])
  })

  it('ignores balances of unknown accounts and rows without a card number', () => {
    const accounts = [makeAccount('265000000000000049RSD', 'RSD')]
    addDebitCardSyncIds(accounts, [
      makeBalance('265999999999999999', 'RSD', '467912******1234'),
      makeBalance('265000000000000049', 'RSD', '')
    ])

    expect(accounts[0].syncIds).toEqual(['265000000000000049RSD'])
  })
})
