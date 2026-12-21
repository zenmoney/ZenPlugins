import { ExtendedTransaction } from '../../../../../types/zenmoney'
// @ts-expect-error Legacy JavaScript converter.
import * as converters from '../../../converters'

const { convertTransaction } = converters as {
  convertTransaction: (operation: unknown, accounts: Record<string, { id: string, instrument: string }>) => ExtendedTransaction | null
}

// mail_inbound 283085. Complete transfer with recipient, phone and account replaced for master.
// The history reports a separate RUB fee on the transfer and no corresponding fee transaction.
it('keeps the outgoing SBP fee on the source movement only', () => {
  const operation = {
    info: {
      id: 4185095074,
      operationType: 'payment',
      skbPaymentOperationType: 'external_sbp_c2c',
      subType: 'external_sbp_c2c',
      hasOfdReceipt: false
    },
    view: {
      operationIcon: 'https://ib.delo.ru/json/icon/893359999v1',
      descriptions: {
        operationDescription: 'Иван Петрович И',
        productDescription: 'Та самая карта',
        productType: 'Со счета карты'
      },
      amounts: {
        amount: 150000,
        currency: 'RUB',
        feeAmount: 640,
        feeCurrency: 'RUB',
        bonusAmount: 0,
        bonusCurrency: null,
        cashBackAmount: 0,
        cashBackCurrency: null
      },
      mainRequisite: 'В Сбербанк по телефону +70000000000',
      category: { id: 394010367, internalCode: 'transfer', name: 'Переводы' },
      state: 'processed',
      dateCreated: '2026-08-11T15:43:11+05:00',
      payWallet: false,
      direction: 'debit',
      comment: null,
      productAccount: '40817810000000000001',
      productCardId: null
    }
  }
  expect(convertTransaction(operation, {
    '40817810000000000001': { id: '40817810000000000001', instrument: 'RUB' }
  })).toEqual({
    date: new Date('2026-08-11T15:43:11+05:00'),
    hold: false,
    merchant: { title: 'Иван Петрович И', city: null, country: null, mcc: null, location: null },
    comment: 'В Сбербанк',
    movements: [
      { id: '4185095074', account: { id: '40817810000000000001' }, sum: -150000, fee: -640, invoice: null },
      { id: null, account: { type: 'ccard', instrument: 'RUB', company: null, syncIds: null }, sum: 150000, fee: 0, invoice: null }
    ]
  })
})
