/* eslint-disable no-irregular-whitespace */
import { assignTransactions } from '../../../api'
import { convertTransaction } from '../../../converters'

describe('convertTransaction', () => {
  it.each([
    [
      {
        amount: '0,00',
        currency: 'KZT',
        date: '26.05.2024',
        description: 'Разблокировка арестованных/заблокированных сумм Выставление К2',
        expense: '0,00',
        fee: '0,00',
        income: '0,00'
      },
      null
    ]
  ])('excludes a release with no account movement before account matching', (apiTransaction, transaction) => {
    // Legacy release from f26282e2f. No PDF was retained. The row has zero
    // income, expense and fee, so it requires no account or balancing entry.
    expect(assignTransactions([{ accountNumber: 'account', currency: 'KZT' }], [apiTransaction])).toEqual([
      { accountNumber: 'account', currency: 'KZT', transactions: [] }
    ])
    expect(convertTransaction(apiTransaction, { id: 'account', instrument: 'KZT' })).toEqual(transaction)
  })
})
