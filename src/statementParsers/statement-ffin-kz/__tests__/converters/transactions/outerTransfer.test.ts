import { AccountType } from '../../../../../types/zenmoney'
import { convertPdfStatementTransaction } from '../../../converters/transactions'

it('uses the original USD amount for the deposit side of a transfer to a KZT card', () => {
  // Freedom Bank card statement, 27 Nov 2026, page 13 and attached ffin-kz log.
  // The PDF places the next row's deposit intake label below this credit. Customer identifiers are anonymized.
  const account = {
    balance: 3394.3,
    id: 'KZ00000B000000001KZT',
    instrument: 'KZT',
    title: 'Deposit Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['1234']
  }
  const transaction = {
    hold: false,
    date: '2026-11-06T00:00:00.000',
    originalAmount: '+50.00 USD',
    amount: '+50.00',
    description: 'Перевод вклада по Договору NoKZ00000B000000002USD от 06.11.2026. Вкладчик: Иванов И.И.',
    statementUid: 'statement-uid',
    originString: '06.11.2026 +50.00 $ USD Пополнение Перевод вклада по Договору NoKZ00000B000000002USD от 06.11.2026. Вкладчик: Иванов И.И.'
  }

  expect(convertPdfStatementTransaction(transaction, account)).toEqual({
    statementUid: 'statement-uid',
    transaction: {
      comment: null,
      movements: [
        {
          id: 'a0eb4d4ec15e',
          account: { id: 'KZ00000B000000001KZT' },
          invoice: { sum: 50, instrument: 'USD' },
          sum: null,
          fee: 0
        },
        {
          id: null,
          account: { type: AccountType.deposit, instrument: 'USD', company: null, syncIds: ['KZ00000B000000002'] },
          invoice: null,
          sum: -50,
          fee: 0
        }
      ],
      hold: false,
      date: new Date('2026-11-06T00:00:00.000'),
      merchant: null
    }
  })
})

it('keeps the USD invoice when a Freedom currency transfer only identifies the receiving side', () => {
  // Freedom Bank card statement, 29 Nov 2026, page 8. Account and contract identifiers are anonymized.
  const account = {
    balance: 3394.3,
    id: 'KZ00000B000000001KZT',
    instrument: 'KZT',
    title: 'Deposit Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['1234']
  }
  const transaction = {
    hold: false,
    date: '2026-11-15T00:00:00.000',
    originalAmount: '+36.88 USD',
    amount: '+36.88',
    description: 'Перевод валюты Freedom на счет KZ00000B000000003USD. По договору №SRV-0000057 от 26.01.2025',
    statementUid: 'statement-uid',
    originString: '15.11.2026 +36.88 $ USD Перевод Перевод валюты Freedom на счет KZ00000B000000003USD. По договору №SRV-0000057 от 26.01.2025'
  }

  expect(convertPdfStatementTransaction(transaction, account)).toEqual({
    statementUid: 'statement-uid',
    transaction: {
      comment: null,
      movements: [{
        id: 'e6a3986c8d10',
        account: { id: 'KZ00000B000000001KZT' },
        invoice: { sum: 36.88, instrument: 'USD' },
        sum: null,
        fee: 0
      }],
      hold: false,
      date: new Date('2026-11-15T00:00:00.000'),
      merchant: {
        title: 'валюты Freedom на счет KZ00000B000000003USD. №SRV-0000057 от 26.01.2025',
        city: null,
        country: null,
        mcc: null,
        location: null,
        category: null
      }
    }
  })
})
