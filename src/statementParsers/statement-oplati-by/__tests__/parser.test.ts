import { parseStatement } from '../parser'

it('parses the complete wallet statement and reconciles the expense with the balance and totals', () => {
  // User-provided Russian PDF export, extracted with parsePdf. Customer identifiers were replaced.
  const text = '\n' +
    '\n' +
    '06.12.2026 15:49\n' +
    'ОАО "Белинвестбанк"\n' +
    ' \n' +
    'Выписка по операциям электронного кошелька BY99BLBB00000000000000000000 ИВАНОВ ИВАН ИВАНОВИЧ 0000000A000AA0 за период с\n' +
    '07.09.2026 по 06.12.2026\n' +
    ' \n' +
    'Валюта кошелька: BYN\n' +
    'Дата открытия кошелька: 2020-04-15\n' +
    'Остаток на начало периода: 2 BYN\n' +
    'Дата и\n' +
    'время\n' +
    'транзакции\n' +
    'Id\n' +
    'операции\n' +
    'Тип\n' +
    'платежа\n' +
    'Приход Расход Остаток\n' +
    'после\n' +
    'операции\n' +
    'Валюта\n' +
    'операции\n' +
    'Детали операции (контрагент)\n' +
    '03.12.2026\n' +
    '18:40\n' +
    '663680259 Оплата\n' +
    'товаров\n' +
    '/услуг\n' +
    '1.2 0.8 BYN Оплата товаров/услуг Коммунальное транспортное унитарное предприятие\n' +
    '"Минсктранс"\n' +
    'Итого\n' +
    'обороты за\n' +
    'период\n' +
    '0 1.2 BYN\n' +
    'Остаток на\n' +
    'конец\n' +
    'периода\n' +
    '0.8 BYN'
  expect(parseStatement(text)).toEqual([{
    walletNumber: 'BY99BLBB00000000000000000000',
    currency: 'BYN',
    periodStart: '2026-09-07',
    periodEnd: '2026-12-06',
    openingBalance: 200,
    closingBalance: 80,
    operations: [{
      id: '663680259',
      date: new Date('2026-12-03T15:40:00Z'),
      type: 'Оплата товаров/услуг',
      details: 'Оплата товаров/услуг Коммунальное транспортное унитарное предприятие "Минсктранс"',
      amount: -120,
      balance: 80
    }]
  }])
})
