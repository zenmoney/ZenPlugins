import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

// Complete products/getCardAccountStatement operations of the USD card account, anonymized; see fixtures/provenance.md.
// Cash withdrawals carry only the operation day: `operationDate` is midnight in Belarus (21:00 UTC of the previous day),
// while `transactionDate` is the posting moment days later.
describe('cash withdrawals', () => {
  const usdCard: AccountOrCard = { id: '3021111111111', type: AccountType.ccard, title: 'Дебетовые БПК, USD SV', instrument: 'USD', syncIds: ['BY66AEBK3014R030011111111111'], balance: 0 }

  it('converts an ATM withdrawal into a transfer to cash on the operation day', () => {
    const operations = [{
      operationName: 'Снятие наличных в устройствах Банка АТМ (физ. лица)',
      operationPlace: 'KRC "EUROPA" BTA ATM',
      merchantId: '2600021',
      transactionAuthCode: '651189',
      transactionDate: 1728290319000,
      operationDate: 1727989200000,
      rrn: '0000001',
      mcc: '6011',
      transactionAmount: 200,
      transactionCurrency: '840',
      operationAmount: 200,
      operationCurrency: '840',
      operationSign: '-1',
      actionGroup: 1802,
      operationClosingBalance: 9575.58,
      cardPAN: '4374890000005678',
      operationCode: 3
    }]

    expect(convertTransactions(operations, usdCard)).toEqual([{
      hold: false,
      date: new Date('2024-10-04T00:00:00.000+03:00'),
      movements: [
        { id: null, account: { id: '3021111111111' }, invoice: null, sum: -200, fee: 0 },
        { id: null, account: { type: AccountType.cash, instrument: 'USD', company: null, syncIds: null }, invoice: null, sum: 200, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })

  it('converts a withdrawal at the bank\'s cash desk into a transfer to cash', () => {
    const operations = [{
      operationName: 'Снятие наличных в устройствах Банка ПВН (физ. лица)',
      operationPlace: 'CBU GOMELDIREKTSIYA NEO PVN',
      merchantId: '2600035',
      transactionAuthCode: '523397',
      transactionDate: 1738656402000,
      operationDate: 1738530000000,
      rrn: '0000003',
      mcc: '6010',
      transactionAmount: 9100,
      transactionCurrency: '840',
      operationAmount: 9100,
      operationCurrency: '840',
      operationSign: '-1',
      actionGroup: 1802,
      operationClosingBalance: 0,
      cardPAN: '4374890000005678',
      operationCode: 3
    }]

    expect(convertTransactions(operations, usdCard)).toEqual([{
      hold: false,
      date: new Date('2025-02-03T00:00:00.000+03:00'),
      movements: [
        { id: null, account: { id: '3021111111111' }, invoice: null, sum: -9100, fee: 0 },
        { id: null, account: { type: AccountType.cash, instrument: 'USD', company: null, syncIds: null }, invoice: null, sum: 9100, fee: 0 }
      ],
      merchant: null,
      comment: null
    }])
  })
})
