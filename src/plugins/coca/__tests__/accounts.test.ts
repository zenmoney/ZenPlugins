import { AccountType } from '../../../types/zenmoney'
import { convertAccounts } from '../converters'

// COCA browser run, 2026-12-30, GET /v1/wallet and /v1/bank/accounts (data).
// Customer identifiers, name, creation time and funded amount anonymized. All 25 entries retained.
it('selects the unified banking balances and keeps SEPA details when the EUR balance is zero', () => {
  const products = {
    wallet: {
      wallet_address: '0x00000000000000000000000000000000000000AA',
      wallet_name: 'Main Wallet',
      wallet_status: 'Confirmed',
      wallet_type: 'Primary',
      chain_id: 8453,
      balances: [
        {
          token_symbol: 'SOL',
          token_address: '0x311935Cd80B76769bF2ecC9D8Ab7635b2139cf82',
          balance: 0,
          balance_precise: '0',
          decimals: 9,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'WETH',
          token_address: '0x4200000000000000000000000000000000000006',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'AAVE',
          token_address: '0x63706e401c06ac8513145b7687A14804d17f814b',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'LINK',
          token_address: '0x88Fb150BDc53A65fe94Dea0c9BA0a6dAf8C6e196',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'TSLAC',
          token_address: '0xb2000000000000000000001e800a7f5189430cD0',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'GOOGLC',
          token_address: '0xb2000000000000000000002D0BA3164cc74f58B7',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'SNDKC',
          token_address: '0xb200000000000000000000397293Cb8cda9a10c5',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'CBHYPE',
          token_address: '0xB200000000000000000000451d033a5000cb479e',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'MSTRC',
          token_address: '0xb2000000000000000000004884b426556b92883d',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'NVDAC',
          token_address: '0xb20000000000000000000078ee7ce2fE4908108C',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'SPCXC',
          token_address: '0xb2000000000000000000007b9fcbd005511aCBd5',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'METAC',
          token_address: '0xb2000000000000000000008bC8786B856E61707C',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'MSFTC',
          token_address: '0xB200000000000000000000Ab99cFa739E253872B',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'AAPLC',
          token_address: '0xb200000000000000000000C2e324d24d7eEcd1fb',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'AMZNC',
          token_address: '0xb200000000000000000000d9192b6B456483C2E8',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'UNI',
          token_address: '0xc3De830EA07524a0761646a6a4e4be0e114a3C83',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'CBLTC',
          token_address: '0xcb17C9Db87B595717C857a08468793f5bAb6445F',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'CBXRP',
          token_address: '0xcb585250f852C6c6bf90434AB21A00f02833a4af',
          balance: 0,
          balance_precise: '0',
          decimals: 6,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'CBBTC',
          token_address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',
          balance: 0,
          balance_precise: '0',
          decimals: 8,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'WEUR',
          token_address: '0x379e120C1921bFD8f5E0A1a3C699e7e800b66606',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'DAI',
          token_address: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb',
          balance: 0,
          balance_precise: '0',
          decimals: 18,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'EURC',
          token_address: '0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42',
          balance: 0,
          balance_precise: '0',
          decimals: 6,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'USDC',
          token_address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
          balance: 0,
          balance_precise: '0',
          decimals: 6,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'WUSD',
          token_address: '0xb4bB2032A73A53C0Aa7Dc9ee2d9658a978fA7bC2',
          balance: 123.456789,
          balance_precise: '123456789123456789123',
          decimals: 18,
          reference_balance: 123.456789,
          reference_balance_precise: '123456789123456789123',
          reference_decimals: 18,
          reference_currency: 'USD'
        },
        {
          token_symbol: 'USDT',
          token_address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2',
          balance: 0,
          balance_precise: '0',
          decimals: 6,
          reference_balance: 0,
          reference_balance_precise: '0',
          reference_decimals: 18,
          reference_currency: 'USD'
        }
      ]
    },
    bankAccounts: [{
      id: '00000000-0000-4000-8000-000000000001:00000000-0000-4000-8000-000000000002',
      currency: 'EUR',
      status: 'Active',
      account_holder: 'Sample Customer',
      account_type: 'Sepa',
      details: {
        iban: 'MT00EXAMPLE0000',
        bic: 'CFTEMTM1',
        account_number: '',
        sort_code: '',
        routing_number: '',
        clabe: '',
        bank_name: '',
        bank_address: ''
      },
      created_at: '2026-01-01T00:00:00.000Z'
    }]
  }
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    // Replaying the same wallet rows must not create duplicate accounts or log customer data.
    const expected = convertAccounts(products)
    const repeated = { ...products.wallet, balances: [...products.wallet.balances, ...products.wallet.balances] }
    expect(convertAccounts({ ...products, wallet: repeated })).toEqual(expected)
    expect(warn.mock.calls).toContainEqual(['COCA skipped balance', 'Duplicate COCA balance'])
  } finally {
    warn.mockRestore()
  }
  expect(convertAccounts(products)).toEqual({
    accounts: [
      {
        id: '0x00000000000000000000000000000000000000aa:EUR',
        title: 'COCA EUR',
        instrument: 'EUR',
        balance: 0,
        type: AccountType.checking,
        syncIds: ['MT00EXAMPLE0000']
      },
      {
        id: '0x00000000000000000000000000000000000000aa:USD',
        title: 'COCA USD',
        instrument: 'USD',
        balance: 123.456789,
        type: AccountType.checking,
        syncIds: ['0x00000000000000000000000000000000000000aa:USD']
      }
    ],
    fetchParams: { chain: 8453 },
    cryptoAccount: {
      id: 'crypto-USD',
      syncIds: ['crypto-USD'],
      title: 'COCA Crypto',
      type: AccountType.checking,
      instrument: 'USD',
      balance: 0
    }
  })
})
