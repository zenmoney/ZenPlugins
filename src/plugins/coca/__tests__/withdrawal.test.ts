import { AccountType } from '../../../types/zenmoney'
import { convertTransactions } from '../converters'

// Wirex published sandbox activity, https://docs.wirexapp.com/docs/retail-withdrawals
// Complete activity with anonymized parties. This is not a live COCA capture.
it('preserves the external EURC amount on a WEUR withdrawal without an end date', () => {
  const date = new Date('2024-01-01T12:05:12Z')
  expect(convertTransactions([
    {
      id: '9efa1a95-0199-df3c-b580-a1d11328f2a4',
      user_address: '0x0000000000000000000000000000000000000001',
      chain_id: 84532,
      type: 'Crypto',
      direction: 'Outbound',
      status: 'Completed',
      source: {
        type: 'Wallet',
        wallet: {
          address: '0x0000000000000000000000000000000000000002'
        }
      },
      destination: {
        type: 'ExternalWallet',
        wallet: {
          address: '0x0000000000000000000000000000000000000003'
        }
      },
      source_amount: {
        amount: -7,
        amount_precise: '-7000000000000000000',
        decimals: 18,
        token_symbol: 'WEUR',
        token_address: '0x5c55F314624718019A326F16a62A05D6C6d8C8A2'
      },
      destination_amount: {
        amount: 7,
        amount_precise: '7000000',
        decimals: 6,
        token_symbol: 'EURC',
        token_address: '0xF70461ffb413981852683657A310892227e3989e'
      },
      rate: {
        ticker: 'EURC/WEUR',
        rate: 1
      },
      operations: [
        {
          hash: '0x991885470b42541400ac542699e39b8226a49f85529368f9ecb50f6fbbd49e77',
          operation_amount: {
            amount: -7,
            amount_precise: '-7000000000000000000',
            decimals: 18,
            token_symbol: 'WEUR',
            token_address: '0x5c55F314624718019A326F16a62A05D6C6d8C8A2'
          },
          transaction_amount: {
            amount: -7,
            amount_precise: '-7000000000000000000',
            decimals: 18,
            currency: 'WEUR'
          },
          resulting_balance: {
            amount: 93,
            amount_precise: '93000000000000000000',
            decimals: 18,
            token_symbol: 'WEUR',
            token_address: '0x5c55F314624718019A326F16a62A05D6C6d8C8A2'
          },
          rate: {
            ticker: 'WEUR/WEUR',
            rate: 1
          },
          status: 'Completed'
        }
      ],
      created_at: '2024-01-01T12:05:12Z',
      activity_steps: [
        {
          type: 'Initiated',
          status: 'Completed',
          created_at: '2024-01-01T12:05:12Z',
          completed_at: '2024-01-01T12:05:12Z'
        },
        {
          type: 'SyntheticUnwrap',
          status: 'Completed',
          created_at: '2024-01-01T12:05:12Z',
          completed_at: '2024-01-01T12:05:12Z'
        },
        {
          type: 'CryptoOut',
          status: 'Completed',
          created_at: '2024-01-01T12:05:12Z',
          completed_at: '2024-01-01T12:05:12Z'
        },
        {
          type: 'Completed',
          status: 'Completed',
          created_at: '2024-01-01T12:05:12Z',
          completed_at: '2024-01-01T12:05:12Z'
        }
      ]
    }
  ], [{ id: 'eur', title: 'COCA EUR', instrument: 'EUR', type: AccountType.checking, syncIds: ['eur'] }], date)).toEqual([{
    date,
    hold: false,
    movements: [
      { id: '9efa1a95-0199-df3c-b580-a1d11328f2a4', account: { id: 'eur' }, sum: -7, invoice: null, fee: 0 },
      {
        id: null,
        sum: 7,
        invoice: null,
        fee: 0,
        account: { type: null, instrument: 'EURC', company: null, syncIds: ['0x0000000000000000000000000000000000000003'] }
      }
    ],
    merchant: null,
    comment: null
  }])
})
