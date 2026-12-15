import { convertAccounts } from '../../../converters'

it('uses the statement closing balance and keeps one account on re-import', () => {
  // Complete parsed record from the Russian wallet PDF export. Wallet number replaced.
  const statement = {
    walletNumber: 'BY99BLBB00000000000000000000',
    currency: 'BYN' as const,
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
  }

  expect(convertAccounts([statement, statement])).toEqual([{
    id: 'BY99BLBB00000000000000000000:BYN',
    type: 'checking',
    title: 'Кошелёк Оплати',
    instrument: 'BYN',
    syncIds: ['BY99BLBB00000000000000000000'],
    balance: 0.8
  }])
})
