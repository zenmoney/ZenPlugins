import { convertAccount, convertCurrencyAccounts } from '../converters'
import { AccountType } from '../../../types/zenmoney'
import { AccountSummary, ExportOperation } from '../models'

describe('convertAccount', () => {
  it.each([
    [
      {
        id: 12345,
        currency: 'EUR',
        totalValue: 1000.50,
        cash: {
          availableToTrade: 100.00,
          reservedForOrders: 0,
          inPies: 50.00
        },
        investments: {
          currentValue: 800.50,
          totalCost: 900.00,
          realizedProfitLoss: 0,
          unrealizedProfitLoss: 100.50
        }
      },
      {
        account: {
          id: '12345',
          type: AccountType.investment,
          title: 'Trading212',
          instrument: 'EUR',
          balance: 950.50,
          syncIds: ['12345']
        },
        card: {
          id: '12345-card',
          type: AccountType.ccard,
          title: 'Trading212 Card',
          instrument: 'EUR',
          balance: 50.00,
          syncIds: ['12345-card']
        }
      }
    ],
    [
      // Observed GET /api/v0/equity/account/summary response (account id sanitized) with open buy limit orders in cash.reservedForOrders
      {
        id: 12345678,
        currency: 'EUR',
        totalValue: 66616.19,
        cash: {
          availableToTrade: 28182.36,
          reservedForOrders: 17648.5,
          inPies: 0
        },
        investments: {
          currentValue: 20785.33,
          totalCost: 26285.96,
          realizedProfitLoss: 452.38,
          unrealizedProfitLoss: -5500.63
        }
      },
      {
        account: {
          id: '12345678',
          type: AccountType.investment,
          title: 'Trading212',
          instrument: 'EUR',
          balance: 66616.19,
          syncIds: ['12345678']
        },
        card: {
          id: '12345678-card',
          type: AccountType.ccard,
          title: 'Trading212 Card',
          instrument: 'EUR',
          balance: 0,
          syncIds: ['12345678-card']
        }
      }
    ],
    [
      {
        id: 99999,
        currency: 'USD',
        totalValue: 5000.00,
        cash: {
          availableToTrade: 2000.00,
          reservedForOrders: 500.00,
          inPies: 100.00
        },
        investments: {
          currentValue: 2500.00,
          totalCost: 2000.00,
          realizedProfitLoss: 100.00,
          unrealizedProfitLoss: 500.00
        }
      },
      {
        account: {
          id: '99999',
          type: AccountType.investment,
          title: 'Trading212',
          instrument: 'USD',
          balance: 5000.00,
          syncIds: ['99999']
        },
        card: {
          id: '99999-card',
          type: AccountType.ccard,
          title: 'Trading212 Card',
          instrument: 'USD',
          balance: 0,
          syncIds: ['99999-card']
        }
      }
    ]
  ])('converts account summary to investment account and card', (accountSummary, expected) => {
    expect(convertAccount(accountSummary as any)).toEqual(expected)
  })

  it('creates null-balance accounts for foreign currencies observed in operations', () => {
    const accountSummary: AccountSummary = {
      id: 12345,
      currency: 'EUR',
      totalValue: 1000.50,
      cash: {
        availableToTrade: 100.00,
        reservedForOrders: 0,
        inPies: 50.00
      },
      investments: {
        currentValue: 800.50,
        totalCost: 900.00,
        realizedProfitLoss: 0,
        unrealizedProfitLoss: 100.50
      }
    }
    const operations: ExportOperation[] = [
      { ID: 'interest-eur-001', Action: 'Interest on cash', 'Time (UTC)': '2025-01-01 02:03:10+00:00', Notes: 'Interest on cash', Total: '0.02', 'Currency (Total)': 'EUR' },
      { ID: 'interest-pln-001', Action: 'Interest on cash', 'Time (UTC)': '2025-01-01 02:03:10+00:00', Notes: 'Interest on cash', Total: '0.01', 'Currency (Total)': 'PLN' },
      { ID: 'interest-usd-001', Action: 'Interest on cash', 'Time (UTC)': '2025-01-03 02:03:15+00:00', Notes: 'Interest on cash', Total: '0.01', 'Currency (Total)': 'USD' },
      {
        ID: 'conv-empty-001',
        Action: 'Currency conversion',
        'Time (UTC)': '2025-05-20 10:28:54+00:00',
        Notes: '10.00 USD -> 8.60 EUR',
        Total: '0.00',
        'Currency (Total)': '',
        'Currency conversion from amount': '10.00',
        'Currency (Currency conversion from amount)': 'USD',
        'Currency conversion to amount': '8.60',
        'Currency (Currency conversion to amount)': 'EUR'
      }
    ]

    expect(convertCurrencyAccounts(accountSummary, operations)).toEqual([
      {
        id: '12345-pln',
        type: AccountType.checking,
        title: 'Trading212 PLN',
        instrument: 'PLN',
        balance: null,
        syncIds: ['12345-pln']
      },
      {
        id: '12345-usd',
        type: AccountType.checking,
        title: 'Trading212 USD',
        instrument: 'USD',
        balance: null,
        syncIds: ['12345-usd']
      }
    ])
  })
})
