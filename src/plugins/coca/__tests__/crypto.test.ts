import fetchMock from 'fetch-mock'
import { AccountType } from '../../../types/zenmoney'
import { InvalidPreferencesError } from '../../../errors'
import { scrape } from '../index'
import { convertCryptoAccount, walletBalances } from '../cryptoBalances'
import type { WalletResult } from '../wallets'
import { walletSettings } from '../api'
import { readRecord, UnsupportedRecord } from '../records'

// PublicNode eth_call balanceOf replies observed on 2026-12-30 for the public Ethereum USDC
// contract address. These are public contract balances, not customer data or COCA login fixtures.
describe('COCA public stablecoin accounts', () => {
  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  it('imports a single USD account without email login or duplicate wallet reads', async () => {
    Object.defineProperty(globalThis, 'ZenMoney', {
      configurable: true, value: { getData: () => null }
    })
    const log = jest.spyOn(console, 'debug').mockImplementation(() => {})
    const url = 'https://ethereum-rpc.publicnode.com'
    fetchMock.post(url, [
      { jsonrpc: '2.0', id: 1, result: '0x00000000000000000000000000000000000000000000000000000038bc496a10' },
      { jsonrpc: '2.0', id: 2, result: '0x0000000000000000000000000000000000000000000000000000000000000000' }
    ])
    await expect(scrape({
      preferences: { ethereum: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48, 0xA0B86991C6218B36C1D19D4A2E9EB0CE3606EB48' },
      isFirstRun: true,
      isInBackground: true,
      fromDate: new Date('2026-01-01T00:00:00Z')
    })).resolves.toEqual({
      accounts: [{
        id: 'crypto-USD',
        syncIds: ['crypto-USD'],
        title: 'COCA Crypto',
        type: AccountType.checking,
        instrument: 'USD',
        balance: 243677.096464
      }],
      transactions: []
    })
    expect(fetchMock.calls(url)).toHaveLength(1)
    expect(fetchMock.lastOptions()?.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json' })
    expect(JSON.parse(String(fetchMock.lastOptions()?.body))).toEqual([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_call',
        params: [{ to: '0xdac17f958d2ee523a2206206994597c13d831ec7', data: '0x70a08231000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' }, 'latest']
      },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'eth_call',
        params: [{ to: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', data: '0x70a08231000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' }, 'latest']
      }
    ])
    expect(JSON.stringify(log.mock.calls)).not.toContain('a0b86991')
  })

  // Primary wallet values are already in USD. Additional addresses only contribute their stablecoin balances.
  it('[model] combines 50 USD in the primary wallet and 50 USDC elsewhere into one 100 USD account', () => {
    expect(convertCryptoAccount(50, [{ USDT: 0, USDC: 50 }])).toEqual({
      id: 'crypto-USD',
      syncIds: ['crypto-USD'],
      title: 'COCA Crypto',
      type: AccountType.checking,
      instrument: 'USD',
      balance: 100
    })
  })

  it('combines both stablecoins after applying Ethereum and BNB Smart Chain decimals', () => {
    const wallets: WalletResult[] = [{
      network: 'ethereum',
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      response: [
        { jsonrpc: '2.0', id: 1, result: '0x00000000000000000000000000000000000000000000000000000038bc496a10' },
        { jsonrpc: '2.0', id: 2, result: '0x0000000000000000000000000000000000000000000000000000000000000000' }
      ]
    }, {
      network: 'bsc',
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      response: [
        { jsonrpc: '2.0', id: 1, result: '0x00000000000000000000000000000000000000000000041be69d9d78b9cf8d02' },
        { jsonrpc: '2.0', id: 2, result: '0x000000000000000000000000000000000000000000000d9b5ef09195e0cbf3e3' }
      ]
    }]
    expect(convertCryptoAccount(0, wallets.map(walletBalances))).toEqual({
      id: 'crypto-USD',
      syncIds: ['crypto-USD'],
      title: 'COCA Crypto',
      type: AccountType.checking,
      instrument: 'USD',
      balance: 327338.0928334479
    })
  })

  // A zero balance must retain the same account identity as a funded wallet.
  it('[model] still reports the crypto account after all funds are spent', () => {
    expect(convertCryptoAccount(0, [])).toEqual({
      id: 'crypto-USD',
      syncIds: ['crypto-USD'],
      title: 'COCA Crypto',
      type: AccountType.checking,
      instrument: 'USD',
      balance: 0
    })
  })

  // A record-level failure must not discard adjacent balances or mask unrelated failures.
  it('[model] excludes only an unsupported balance from the USD total and logs its reason', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const balances = [50, null, 50].map(value => readRecord('balance', () => {
      if (value == null) throw new UnsupportedRecord('Missing USD valuation')
      return value
    }) ?? 0)
    expect(convertCryptoAccount(0, balances.map(USDT => ({ USDT })))).toEqual({
      id: 'crypto-USD',
      syncIds: ['crypto-USD'],
      title: 'COCA Crypto',
      type: AccountType.checking,
      instrument: 'USD',
      balance: 100
    })
    const failure = new Error('Unexpected error')
    expect(() => readRecord('balance', () => { throw failure })).toThrow(failure)
    expect(warn.mock.calls).toEqual([['COCA skipped balance', 'Missing USD valuation']])
  })

  // Only public addresses should leave the settings boundary.
  it('[model] rejects key-length hex input before contacting a provider', () => {
    expect(() => walletSettings({ ethereum: '0x' + '1'.repeat(64) })).toThrow(InvalidPreferencesError)
  })
})
