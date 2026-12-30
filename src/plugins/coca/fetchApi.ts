import { networks, Wallet } from './wallets'
import { fetch } from '../../common/network'
import type { Session } from './types'

// Public application identifier from COCA Android 3.15.0 (com.wirex.wallet, build 315015).
const privy = 'https://auth.privy.io/api/v1'
const appId = 'cmg6owd3601ivk70dtezao5nb'
const banking = 'https://api-baas.wirexapp.com/api'

type Reply = Promise<{ status: number, body: unknown }>

async function request (url: string, headers: Record<string, string>, body?: object): Reply {
  // Avoid retaining raw credentials or customer details in parse errors and network logs.
  const response = await fetch(url, {
    method: body == null ? 'GET' : 'POST',
    redirect: 'manual',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body == null ? undefined : JSON.stringify(body),
    log: false
  })
  console.debug('COCA', url.split('/v1/accounts/')[0], response.status)
  if (typeof response.body !== 'string') throw new Error('Invalid COCA response')
  try {
    return { status: response.status, body: JSON.parse(response.body) }
  } catch {
    throw new Error(`Invalid COCA JSON (HTTP ${response.status})`)
  }
}

function privyHeaders (): Record<string, string> {
  const headers: Record<string, string> = { 'privy-app-id': appId, 'privy-client': 'react-auth:3.51.3' }
  // The debug proxy forwards only explicit headers. Keep the runner's actual origin.
  const origin = globalThis.location?.origin
  if (origin === 'http://localhost:3000') headers.Origin = origin
  return headers
}

export const sendCode = async (email: string): Reply => await request(privy + '/passwordless/init', privyHeaders(), { email })
export const verifyCode = async (email: string, code: string): Reply =>
  await request(privy + '/passwordless/authenticate', privyHeaders(), { email, code, mode: 'no-signup' })

export const refresh = async (session: Session): Reply => await request(privy + '/sessions', {
  ...privyHeaders(), Authorization: `Bearer ${session.privyAccess ?? session.token}`
}, { refresh_token: session.refresh })

function bankHeaders (token: string, chain: number): Record<string, string> {
  return { Authorization: `Bearer ${token}`, 'X-Chain-Id': String(chain) }
}

export const authorize = async (session: Session): Reply => await request(banking + '/v1/user/authorize', {
  ...bankHeaders(session.token, 8453), Identity: `Bearer ${session.identity}`
}, {})

export const wallet = async (token: string): Reply => await request(banking + '/v1/wallet', bankHeaders(token, 8453))
export const bankAccounts = async (token: string): Reply => await request(banking + '/v1/bank/accounts', bankHeaders(token, 8453))
export const activity = async (token: string, chain: number, page: number, size: number): Reply =>
  await request(`${banking}/v2/activity/feed?page_number=${page}&page_size=${size}`, bankHeaders(token, chain))

// Public ledger reads have no COCA headers or credentials. One request per network/address.
export async function readWallet ({ network, address }: Wallet): Reply {
  const config = networks[network]
  if (network === 'tron') return await request(config.url + address, {})
  if (network === 'solana') {
    return await request(config.url, {}, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [
        address,
        { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
        { encoding: 'jsonParsed', commitment: 'confirmed' }
      ]
    })
  }
  const { usdt, usdc } = networks[network]
  const data = '0x70a08231' + address.slice(2).padStart(64, '0')
  return await request(config.url, {}, [usdt, usdc].map((to, i) => ({
    jsonrpc: '2.0', id: i + 1, method: 'eth_call', params: [{ to, data }, 'latest']
  })))
}
