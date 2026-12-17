/* eslint-disable no-irregular-whitespace */
import { assignTransactions } from '../../../api'
import { convertTransaction } from '../../../converters'

describe('convertTransaction', () => {
  it.each([
    [
      {
        amount: '0,00',
        currency: '',
        date: '10.08.2024',
        description: 'Ежемесячная комиссия за обслуживание карточки Regular Charge',
        expense: '0,00',
        fee: '-150,00',
        income: '0,00'
      },
      {
        hold: false,
        date: new Date('2024-08-10'),
        movements: [
          {
            id: null,
            account: { id: 'account' },
            invoice: null,
            sum: -150,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Ежемесячная комиссия за обслуживание карточки Regular Charge'
      }
    ]
  ])('keeps the unnumbered fee on the only statement account through conversion', (apiTransaction, transaction) => {
    // Legacy fee record from e784ba24a. It has no row identifier at the converter
    // boundary. The original PDF for the reported import failures is unavailable.
    const accounts = assignTransactions([{ accountNumber: 'account', currency: 'KZT' }], [apiTransaction])
    expect(accounts).toEqual([{ accountNumber: 'account', currency: 'KZT', transactions: [apiTransaction] }])
    expect(convertTransaction(accounts[0].transactions[0], { id: 'account', instrument: 'KZT' })).toEqual(transaction)
  })
})
