import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

// Complete products/getCardAccountStatement operation of the USD card account, anonymized; see fixtures/provenance.md.
describe('cash deposits', () => {
  const usdCard: AccountOrCard = { id: '3021111111111', type: AccountType.ccard, title: 'Дебетовые БПК, USD SV', instrument: 'USD', syncIds: ['BY66AEBK3014R030011111111111'], balance: 0 }

  // An account operation at the bank's cash desk in 2023, when the customer had no other account to transfer from.
  it('converts a deposit at the cash desk into a transfer from cash', () => {
    const operations = [{
      operationName: 'Пополнение счета в кассе',
      transactionDate: 1698838116000,
      operationDate: 1698838116000,
      transactionAmount: 15,
      transactionCurrency: '840',
      operationAmount: 15,
      operationCurrency: '840',
      operationSign: '1',
      actionGroup: 2,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 3,
      operationCode: 2
    }]

    expect(convertTransactions(operations, usdCard)).toEqual([{
      hold: false,
      date: new Date('2023-11-01T11:28:36.000Z'),
      movements: [
        { id: null, account: { id: '3021111111111' }, invoice: null, sum: 15, fee: 0 },
        { id: null, account: { type: AccountType.cash, instrument: 'USD', company: null, syncIds: null }, invoice: null, sum: -15, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })
})
