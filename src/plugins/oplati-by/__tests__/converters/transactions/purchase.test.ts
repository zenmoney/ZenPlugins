import { AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

it('imports one purchase with its counterparty and bank operation ID when the statement is selected twice', () => {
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
  const account = {
    id: 'BY99BLBB00000000000000000000:BYN',
    type: AccountType.checking as const,
    title: 'Кошелёк Оплати',
    instrument: 'BYN',
    syncIds: ['BY99BLBB00000000000000000000'],
    balance: 0.8
  }

  expect(convertTransactions([statement, statement], [account])).toEqual([{
    hold: false,
    date: new Date('2026-12-03T15:40:00Z'),
    movements: [{
      id: 'BY99BLBB00000000000000000000:BYN:663680259',
      account: { id: 'BY99BLBB00000000000000000000:BYN' },
      invoice: null,
      sum: -1.2,
      fee: 0
    }],
    merchant: {
      title: 'Коммунальное транспортное унитарное предприятие "Минсктранс"',
      city: null,
      country: null,
      mcc: null,
      location: null
    },
    comment: null
  }])
})
