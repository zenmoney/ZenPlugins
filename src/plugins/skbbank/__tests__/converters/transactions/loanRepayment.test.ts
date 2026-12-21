import { ExtendedTransaction } from '../../../../../types/zenmoney'
// @ts-expect-error Legacy JavaScript converter.
import * as converters from '../../../converters'

const { convertTransaction } = converters as {
  convertTransaction: (operation: unknown, accounts: Record<string, { id: string, instrument: string }>) => ExtendedTransaction | null
}

// mail_inbound 282651. Complete operation with a replacement payment account for master.
// The bank reports a payment from this account, without the loan principal/interest split.
it('keeps the posted repayment debit without assuming the entire amount reduced the loan balance', () => {
  const operation = {
    info: {
      id: 5207672891,
      operationType: 'account_transaction',
      skbPaymentOperationType: null,
      subType: 'loan-repayment',
      hasOfdReceipt: false
    },
    view: {
      operationIcon: 'https://ib.delo.ru/json/icon/394009706v1',
      descriptions: {
        operationDescription: 'Погашение кредита',
        productDescription: 'Та самая карта',
        productType: 'Со счета'
      },
      amounts: {
        amount: 13900,
        currency: 'RUB',
        feeAmount: 0,
        feeCurrency: 'RUB',
        bonusAmount: 0,
        bonusCurrency: 'RUB',
        cashBackAmount: 0,
        cashBackCurrency: 'RUB'
      },
      mainRequisite: '"Потребительский кредит «Простой и удобный» (СКБ)" от 06.05.2024 на сумму 616\u00a0950,00 рублей',
      category: { id: 394010369, internalCode: 'loan', name: 'Кредиты' },
      state: 'processed',
      dateCreated: '2026-12-03T11:00:06+05:00',
      payWallet: null,
      direction: 'debit',
      comment: null,
      productAccount: '40817810000000000001',
      productCardId: null
    }
  }
  expect(convertTransaction(operation, {
    '40817810000000000001': { id: '40817810000000000001', instrument: 'RUB' }
  })).toEqual({
    date: new Date('2026-12-03T11:00:06+05:00'),
    hold: false,
    movements: [{ id: '5207672891', account: { id: '40817810000000000001' }, sum: -13900, fee: 0, invoice: null }],
    comment: 'Погашение кредита',
    merchant: null
  })
})
