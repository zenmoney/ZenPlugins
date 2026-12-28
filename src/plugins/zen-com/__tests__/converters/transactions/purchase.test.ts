import { convertTransactions } from '../../../converters'
import { accounts, entries, accountId } from '../../../__fixtures__/conversion'
import { stringAt } from '../../../validation'
import { AccountType } from '../../../../../types/zenmoney'
import type { AccountOrCard } from '../../../../../types/zenmoney'

describe('ZEN.COM captured purchase', () => {
  it('AMOUNT-001, MERCHANT-001/003 and COMMENT-002 preserves purchase currency and separate merchant place fields', () => {
    const row = entries[11]
    expect(convertTransactions([row], accounts(), new Set([accountId]))).toEqual([{
      date: new Date('2026-09-27T16:16:12Z'),
      hold: false,
      movements: [{ id: `${stringAt(row, 'id')}:${accountId}`, account: { id: accountId }, sum: -11.19, invoice: { sum: -1309.65, instrument: 'RSD' }, fee: 0 }],
      merchant: { title: 'MP101 OAZA', city: 'BEOGRAD', country: 'SRB', mcc: null, location: null },
      comment: null
    }])
  })
  it('MERCHANT-003 keeps a three-digit terminal MCC of a card purchase', () => {
    const plnId = '00000000-0000-4000-8000-000000000101'
    const account: AccountOrCard = { id: plnId, type: AccountType.checking, title: 'ZEN.COM PLN', instrument: 'PLN', syncIds: ['GB00TCCL04140400000101'], balance: null }
    const row = {
      id: '00000000-0000-3000-8000-0000000000b1',
      transaction: {
        original: { amount: '4.00', currency: 'PLN' },
        settlement: { amount: '4.00', currency: 'PLN' },
        settlementEur: { amount: '0.90', currency: 'EUR' },
        exchangeRate: '1.000000',
        fee: { amount: { amount: '0.00', currency: 'PLN' }, chargeType: null },
        transactionType: 'HTP_PURCHASE',
        transactionSubtype: 'HST_CARD',
        status: 'HTS_ACCEPTED',
        title: '1101',
        subTitle: null,
        createdAt: '2026-12-08T11:12:11Z',
        owner: {
          name: 'Alex Example',
          addressLine1: 'Example Street 12/4',
          addressLine2: '00-000 Example City',
          accounts: [{ id: plnId, number: 'GB00TCCL04140400000101', bic: 'TCCLGB3L', direction: 'HTD_DEBIT' }],
          card: { id: '00000000-0000-7000-8000-000000001101', maskedCardNumber: '555555******1101', cardAlias: null, type: 'Mastercard' },
          merchantDetails: null
        },
        party: { name: 'ExampleVet', addressLine1: 'Example City', addressLine2: 'POL', account: null, card: null },
        terminal: { mcc: '742' },
        reasonCode: null,
        reasonDescription: null,
        externalTransactionUrl: null,
        externalTransactionId: '!000001-000000000400-261208121209.',
        additionalInfo: {
          loyaltyProgram: { bonusCurrency: null, bonusUnitAmount: null, bonusSubunitAmount: null, loyaltyCurrency: 'SHARD', proportionalLoyaltyAmount: '0.269697' }
        }
      },
      hasAttachment: false,
      tagMap: { ecommerceTransaction: 'false' }
    }
    expect(convertTransactions([row], [account], new Set([plnId]))).toEqual([{
      date: new Date('2026-12-08T11:12:11Z'),
      hold: false,
      movements: [{ id: `00000000-0000-3000-8000-0000000000b1:${plnId}`, account: { id: plnId }, sum: -4, invoice: null, fee: 0 }],
      merchant: { title: 'ExampleVet', city: 'Example City', country: 'POL', mcc: 742, location: null },
      comment: null
    }])
  })
})
