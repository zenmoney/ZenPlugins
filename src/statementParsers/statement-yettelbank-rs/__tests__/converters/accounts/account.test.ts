import { AccountType } from '../../../../../types/zenmoney'
import { convertAccounts } from '../../../converters'
import { ParsedStatement } from '../../../models'

function statement (balanceDate: string, balance: number): ParsedStatement {
  return {
    account: {
      accountNumber: '115000000000000000',
      kind: 'current',
      instrument: 'RSD',
      balance,
      available: balance,
      balanceDate,
      productName: 'Multivalutni račun - rezidenti',
      holderName: 'Petar Jovan Petrović',
      termDeposit: null
    },
    transactions: []
  }
}

describe('convertAccounts', () => {
  it('merges monthly statements of one account and takes the latest balance regardless of file order', () => {
    const september = statement('2026-09-30', 50046.03)
    const october = statement('2026-10-31', 11072.98)

    expect(convertAccounts([october, september])).toEqual([
      {
        id: '115000000000000000-RSD',
        type: AccountType.checking,
        title: 'Multivalutni račun - rezidenti',
        instrument: 'RSD',
        balance: 11072.98,
        syncIds: ['115000000000000000']
      }
    ])
  })

  it('keeps different currencies as separate accounts', () => {
    const rsd = statement('2026-10-31', 11072.98)
    const eur: ParsedStatement = {
      account: {
        accountNumber: '115000000000000000',
        kind: 'current',
        instrument: 'EUR',
        balance: 25.5,
        available: 25.5,
        balanceDate: '2026-10-31',
        productName: 'Multivalutni račun - rezidenti',
        holderName: 'Petar Jovan Petrović',
        termDeposit: null
      },
      transactions: []
    }

    expect(convertAccounts([rsd, eur]).map(a => a.id)).toEqual([
      '115000000000000000-RSD',
      '115000000000000000-EUR'
    ])
  })

  it('reports available funds separately when an overdraft limit makes them differ', () => {
    const overdrawn: ParsedStatement = { ...statement('2026-09-30', -300), account: { ...statement('2026-09-30', -300).account, available: 19700 } }

    expect(convertAccounts([overdrawn])).toEqual([
      {
        id: '115000000000000000-RSD',
        type: AccountType.checking,
        title: 'Multivalutni račun - rezidenti',
        instrument: 'RSD',
        balance: -300,
        available: 19700,
        syncIds: ['115000000000000000']
      }
    ])
  })
})
