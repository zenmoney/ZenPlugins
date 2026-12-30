import { AccountType } from '../../../types/zenmoney'
import { convertTransactions } from '../converters'

// Wirex published v2 feed response, https://docs.wirexapp.com/docs/retail-activity-history
// Complete activity with anonymized parties. This is not a live COCA capture.
it('skips a SEPA credit only when its account is unavailable and includes both date boundaries', () => {
  const date = new Date('2026-07-01T10:02:49.000Z')
  const activities = [
    {
      id: 'beedaf4f-d0de-48ee-8bdf-c6c624af90ef',
      user_address: '0x0000000000000000000000000000000000000001',
      chain_id: 8453,
      source: {
        type: 'SepaBankAccount',
        bank_account: {
          iban: 'MT00EXAMPLE0000',
          bic: 'CFTEMTM1',
          owner_name: 'Sample Sender',
          is_business: false
        }
      },
      destination: {
        type: 'Wallet',
        wallet: {
          address: '0x0000000000000000000000000000000000000002'
        }
      },
      status: 'Completed',
      status_reason: 'credit_done',
      source_amount: {
        amount: 50,
        amount_precise: '50000000000000000000',
        decimals: 18,
        currency: 'EUR'
      },
      destination_amount: {
        amount: 50,
        amount_precise: '50000000000000000000',
        decimals: 18,
        token_symbol: 'WEUR',
        token_address: '0x5c55F314624718019A326F16a62A05D6C6d8C8A2'
      },
      rate: {
        ticker: 'EUR/WEUR',
        rate: 1
      },
      type: 'Sepa',
      reference: 'NJOZWZXIUGWVETREJUJO',
      direction: 'Inbound',
      operations: [
        {
          hash: '0x0f06c300e33f6a53dc634ab17e7f8de085d01468d985ef8bcdc87a9f83da0a34',
          operation_amount: {
            amount: 50,
            amount_precise: '50000000000000000000',
            decimals: 18,
            token_symbol: 'WEUR',
            token_address: '0x5c55F314624718019A326F16a62A05D6C6d8C8A2'
          },
          transaction_amount: {
            amount: 50,
            amount_precise: '50000000000000000000',
            decimals: 18,
            currency: 'EUR'
          },
          resulting_balance: {
            amount: 1631.07,
            amount_precise: '1631070000000000000000',
            decimals: 18,
            token_symbol: 'WEUR',
            token_address: '0x5c55F314624718019A326F16a62A05D6C6d8C8A2'
          },
          rate: {
            ticker: 'EUR/WEUR',
            rate: 1
          },
          status: 'Completed',
          operation_id: 'beedaf4f-d0de-48ee-8bdf-c6c624af90ef'
        }
      ],
      created_at: '2026-07-01T10:02:49.000Z',
      activity_steps: [
        {
          type: 'Initiated',
          status: 'Completed',
          created_at: '2026-07-01T10:03:00.000Z',
          completed_at: '2026-07-01T10:03:00.000Z'
        },
        {
          type: 'BankIn',
          status: 'Completed',
          created_at: '2026-07-01T10:03:00.000Z',
          completed_at: '2026-07-01T10:03:00.000Z'
        },
        {
          type: 'Review',
          status: 'Completed',
          created_at: '2026-07-01T10:03:00.000Z',
          completed_at: '2026-07-01T10:03:00.000Z'
        },
        {
          type: 'CryptoIn',
          status: 'Completed',
          created_at: '2026-07-01T10:03:00.000Z',
          completed_at: '2026-07-01T10:03:00.000Z'
        },
        {
          type: 'Completed',
          status: 'Completed',
          created_at: '2026-07-01T10:03:00.000Z',
          completed_at: '2026-07-01T10:03:00.000Z'
        }
      ]
    }
  ]
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    expect(convertTransactions(activities, [], date, date)).toEqual([])
    expect(warn.mock.calls).toEqual([['COCA skipped operation', 'Missing COCA movement account']])
  } finally {
    warn.mockRestore()
  }
  expect(convertTransactions(activities, [{ id: 'eur', title: 'COCA EUR', instrument: 'EUR', type: AccountType.checking, syncIds: ['eur'] }], date, date)).toEqual([{
    date,
    hold: false,
    movements: [
      {
        id: null,
        sum: -50,
        invoice: null,
        fee: 0,
        account: { type: null, instrument: 'EUR', company: null, syncIds: ['MT00EXAMPLE0000'] }
      },
      { id: 'beedaf4f-d0de-48ee-8bdf-c6c624af90ef', account: { id: 'eur' }, sum: 50, invoice: null, fee: 0 }
    ],
    merchant: { title: 'Sample Sender', mcc: null, city: null, country: null, location: null },
    comment: 'NJOZWZXIUGWVETREJUJO'
  }])
})
