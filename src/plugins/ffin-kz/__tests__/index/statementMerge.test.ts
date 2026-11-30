import { AccountOrCard, AccountType } from '../../../../types/zenmoney'
import { StatementEntry } from '../../models'
import { mergeStatementAccounts, mergeStatementTransactions } from '../../statementMerge'

describe('[model] overlapping statements', () => {
  it('keeps the largest observed multiplicity and stable distinct IDs when file order changes', () => {
    // Identical normalized rows can represent multiple operations in one statement.
    const entry: StatementEntry = {
      rowFingerprint: 'same opaque row fingerprint',
      transaction: {
        hold: false,
        date: new Date('2026-11-07T00:00:00.000Z'),
        comment: null,
        merchant: null,
        movements: [
          { id: 'existing-id', account: { id: 'card' }, sum: 100, invoice: null, fee: 0 },
          { id: null, account: { id: 'deposit' }, sum: -100, invoice: null, fee: 0 }
        ]
      }
    }
    const partial = [entry]
    const complete = [entry, entry, entry]
    const first = mergeStatementTransactions([partial, complete])
    const reversed = mergeStatementTransactions([complete, partial])
    expect(first).toEqual(reversed)
    expect(first.map(({ transaction }) => transaction.movements.map(({ id, sum }) => [id, sum]))).toEqual([
      [['existing-id', 100], [null, -100]],
      [['existing-id:2', 100], [null, -100]],
      [['existing-id:3', 100], [null, -100]]
    ])
    expect(entry.transaction.movements[0].id).toBe('existing-id')
  })

  it('returns the balance from the latest dated account snapshot in either order', () => {
    // The date of the snapshot determines which account metadata survives a merged import.
    const card: AccountOrCard = { id: 'card', title: 'Card', type: AccountType.ccard, instrument: 'KZT', syncIds: ['card'], balance: 20 }
    const older = { account: { ...card, balance: 10 }, balanceDate: '2026-11-27', transactions: [] }
    const newer = { account: card, balanceDate: '2026-11-29', transactions: [] }

    expect(mergeStatementAccounts([older, newer])).toEqual([card])
    expect(mergeStatementAccounts([newer, older])).toEqual([card])
  })
})
