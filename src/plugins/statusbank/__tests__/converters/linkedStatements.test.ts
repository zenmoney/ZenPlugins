import { ExtendedTransaction } from '../../../../types/zenmoney'
// @ts-expect-error Legacy JavaScript converters.
import * as legacyConverters from '../../converters'

interface Account { id: string, instrument: string }
const { convertTransaction, deduplicateTransactions } = legacyConverters as {
  convertTransaction: (raw: unknown, account: Account, source: string) => ExtendedTransaction
  deduplicateTransactions: (transactions: ExtendedTransaction[], accounts: Account[]) => ExtendedTransaction[]
}

// mail_inbound 278569, build 82. Complete parsed rows, card and account identifiers replaced for master.
it('keeps the purchase time and MCC when the linked statement only has the operation day', () => {
  const account = { id: 'MB-000006-0004-0216000001', instrument: 'BYN' }
  const purchase = convertTransaction({
    cardNum: '123456******0001',
    date: '02.12.2026 18:10:39',
    description: null,
    type: 'Покупка товара / получение услуг',
    amountReal: -11.5,
    currencyReal: 'BYN',
    amount: -11.5,
    currency: 'BYN',
    place: 'KAFE "GRIL-KEBAB"',
    authCode: '895806',
    mcc: '5812'
  }, account, 'card-statement')
  const register = convertTransaction({
    cardNum: null,
    date: '02.12.2026 00:00:00',
    reflectedDate: '04.12.2026 00:00:00',
    description: 'Списание согласно реестру карт-чеков №9277 от 04.12.2026',
    type: 'Списание согласно реестру карт-чеков №9277 от 04.12.2026',
    amountReal: -11.5,
    currencyReal: 'BYN',
    amount: -11.5,
    currency: 'BYN',
    place: 'Списание согласно реестру карт-чеков №9277 от 04.12.2026',
    authCode: null,
    mcc: null,
    statementType: 'account'
  }, account, 'card-account-statement')
  expect(deduplicateTransactions([register, purchase], [account])).toEqual([{
    date: new Date('2026-12-02T18:10:39'),
    hold: false,
    movements: [{ id: '895806', account: { id: 'MB-000006-0004-0216000001' }, invoice: null, sum: -11.5, fee: 0 }],
    merchant: { fullTitle: 'KAFE "GRIL-KEBAB"', mcc: 5812, location: null },
    comment: null
  }])
})

it('matches a BYN ERIP credit with its corresponding latest operation', () => {
  const account = { id: 'MB-000006-0004-0216000001', instrument: 'BYN' }
  const credit = convertTransaction({
    cardNum: '123456******0001',
    date: '06.12.2026 13:56:27',
    description: null,
    type: 'ZACHISLENIE NA SCHET',
    amountReal: 400,
    currencyReal: 'BYN',
    amount: null,
    currency: null,
    place: '899997, EPOS, STATUSBANK ABS',
    authCode: '864397',
    mcc: null
  }, account, 'latest-operations')
  const register = convertTransaction({
    cardNum: null,
    date: '06.12.2026 00:00:00',
    reflectedDate: '06.12.2026 13:56:05',
    description: 'Зачисление согласно реестру ЕРИП - онлайн от 06.12.2026',
    type: 'Зачисление согласно реестру ЕРИП - онлайн от 06.12.2026',
    amountReal: 400,
    currencyReal: 'BYN',
    amount: 400,
    currency: 'BYN',
    place: 'Зачисление согласно реестру ЕРИП - онлайн от 06.12.2026',
    authCode: null,
    mcc: null,
    statementType: 'account'
  }, account, 'card-account-statement')
  expect(deduplicateTransactions([credit, register], [account])).toEqual([{
    date: new Date('2026-12-06T13:56:27'),
    hold: false,
    movements: [{ id: '864397', account: { id: 'MB-000006-0004-0216000001' }, invoice: null, sum: 400, fee: 0 }],
    merchant: { fullTitle: 'STATUSBANK ABS', mcc: null, location: null },
    comment: null
  }])
})
