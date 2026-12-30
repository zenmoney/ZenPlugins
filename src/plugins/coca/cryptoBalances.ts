import get, { getOptArray, getOptString } from '../../types/get'
import { AccountOrCard, AccountType } from '../../types/zenmoney'
import { networks, WalletResult } from './wallets'

interface Balances { USDT: number, USDC?: number }

function units (raw: unknown): number {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new Error('Invalid stablecoin amount')
  const balance = Number(raw) / 1e6
  if (!Number.isFinite(balance)) throw new Error('Invalid stablecoin balance')
  return balance
}

function solanaBalances (response: unknown, address: string): Balances {
  const items = getOptArray(response, 'result.value')
  if (items == null || get(response, 'error') != null) throw new Error('Solana token accounts unavailable')
  const totals = { USDT: 0, USDC: 0 }
  for (const item of items) {
    const info = get(item, 'account.data.parsed.info')
    const mint = getOptString(info, 'mint')
    if (mint == null || get(info, 'owner') !== address) throw new Error('Unexpected Solana token account')
    if (mint !== networks.solana.usdt && mint !== networks.solana.usdc) continue
    if (get(info, 'tokenAmount.decimals') !== 6) throw new Error('Unexpected Solana token decimals')
    totals[mint === networks.solana.usdt ? 'USDT' : 'USDC'] += units(get(info, 'tokenAmount.amount'))
  }
  return totals
}

function tronBalance (response: unknown): Balances {
  const data = getOptArray(response, 'data')
  if (get(response, 'success') !== true || data == null || data.length > 1) throw new Error('TRON account unavailable')
  if (data.length === 0) return { USDT: 0 }
  const tokens = getOptArray(data[0], 'trc20')
  if (tokens == null) throw new Error('Missing TRON token list')
  const contract = networks.tron.usdt
  const token = tokens.find(item => get(item, contract) != null)
  return { USDT: token == null ? 0 : units(get(token, contract)) }
}

function evmBalances (response: unknown, decimals: number): Balances {
  if (!Array.isArray(response) || response.length !== 2) throw new Error('Incomplete token balance batch')
  const replies: unknown[] = response
  function balance (id: number): number {
    const reply = replies.find(entry => get(entry, 'id') === id)
    const result = getOptString(reply, 'result')
    if (result == null || !/^0x[0-9a-f]{64}$/i.test(result) || get(reply, 'error') != null) {
      throw new Error('Invalid token balance response')
    }
    return parseInt(result, 16) / 10 ** decimals
  }
  return { USDT: balance(1), USDC: balance(2) }
}

export function walletBalances ({ network, address, response }: WalletResult): Balances {
  if (network === 'solana') return solanaBalances(response, address)
  if (network === 'tron') return tronBalance(response)
  return evmBalances(response, network === 'bsc' ? 18 : 6)
}

// Public address reads have token quantities only. Value USDT and USDC at USD parity.
export function convertCryptoAccount (primaryUsd: number, additional: Balances[]): AccountOrCard {
  let balance = primaryUsd
  for (const { USDT, USDC } of additional) {
    balance += USDT + (USDC ?? 0)
  }
  const id = 'crypto-USD'
  return { id, syncIds: [id], title: 'COCA Crypto', type: AccountType.checking, instrument: 'USD', balance }
}
