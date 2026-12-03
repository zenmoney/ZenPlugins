import { convertTransactions } from '../../../converters'
import { Account, AccountType } from '../../../../../types/zenmoney'

// Complete selected source object: fixture provenance documents the browser capture.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const source = require('../../fixtures/operations.json') as { operations: unknown[] }
const account: Account = { id: '900002', type: AccountType.ccard, title: 'Test', instrument: 'RUB', syncIds: ['test-account'] }

it('converts the complete transfer source record with a stable bank ID', () => {
  const expected = { ...{ hold: false, movements: [{ id: '900000', account: { id: '900002' }, sum: -3500, fee: 0, invoice: null }], merchant: { title: 'Иван Иванович Тестов', country: null, city: null, mcc: null, location: null }, comment: 'Перевод средств по номеру телефона +7 (900) 000-00-00. Без налога (НДС)' }, date: new Date('2026-09-20T08:41:00.000Z') }
  const result = convertTransactions([source.operations[0]], account, new Date('2025-01-01T00:00:00Z'))
  expect(result).toEqual([expected])
  expect(convertTransactions([source.operations[0]], account, new Date('2025-01-01T00:00:00Z'))).toEqual(result)
})

// Complete browser pfmTape capture (2026-12-02, anonymized): bank-declined SBP organization transfer without a posted movement.
it('does not import the observed declined SBP organization transfer as a debit', () => {
  const raw = {
    id: 940030,
    amount: -1005.96,
    categoryCode: 'TRANSFER',
    pfmCategoryTO: {
      code: 'TRANSFER',
      kind: '-',
      name: 'Переводы',
      enName: 'Transfers',
      icon: 'pfm-finance',
      color: '4DBE74'
    },
    currency: {
      shortName: 'р.',
      code: 'RUB',
      name: 'Российский рубль',
      roundDecimals: -2
    },
    details: 'ООО БУРГЕР РУС',
    payeeName: 'ООО БУРГЕР РУС\nООО "ПЭЙМАСТЕР"',
    payerAccount: '40817810000000000002',
    additionalComment: 'Оплата заказа в Бургер Кинг',
    state: {
      name: 'Отклонён',
      color: 'FF0000',
      date: 1771934787000,
      dateS: '24.02.2026 19:06',
      code: 'failed',
      comment: '20. Запрет проводки на 4082'
    },
    operDate: '24.02.2026',
    pfmIcon: 'pfm_stop',
    pfmIconObject: {
      icon: 'fps',
      iconColor: null,
      backgroundColor: null
    },
    pfmOperationId: 940030,
    payeeBankName: 'АО "Банк Русский Стандарт"',
    payeeBankBic: '044525151',
    payerName: 'Иванова Наталья Николаевна',
    payerBankName: 'БАНК "ЛЕВОБЕРЕЖНЫЙ" (ПАО)',
    payerBankBic: '045004850',
    canSendPrintedForm: false,
    printedFormInfo: {
      paymentAvailable: false,
      chequeAvailable: false
    },
    canChangeCategory: false,
    orderId: 940031,
    orderFormType: 'FPS_TRANSFER_ORG',
    hold: false,
    operDateTime: '24.02.2026 15:06 мск',
    accountId: 920002,
    mccCodeAndCategory: '',
    canSaveTemplate: false,
    sbpOperDateTime: '24.02.2026 19:06',
    address: ', , Москва, пер Медовый, , 5, стр.1, ',
    showUpCommission: false,
    dpTransferChina: false
  }
  const checkingAccount: Account = {
    id: '920002',
    type: AccountType.checking,
    title: 'Текущий счёт',
    instrument: 'RUB',
    syncIds: ['40817810000000000002'],
    balance: 50000,
    archived: false
  }
  expect(convertTransactions([raw], checkingAccount, new Date('2026-01-01T00:00:00+03:00'))).toEqual([])
})
