import { networks, Network, Preferences, Wallet, WalletResult } from './wallets'
import { ui } from '../../common/ui'
import { InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError } from '../../errors'
import get, { getOptArray, getOptString } from '../../types/get'
import * as http from './fetchApi'
import type { FetchParams, Products, Session } from './types'

function present (value: string | undefined | null): value is string {
  return value != null && value !== ''
}

function checked (response: { status: number, body: unknown }, step: string): unknown {
  if (response.status >= 200 && response.status < 300) return response.body
  // Only surface provider error identifiers. Descriptions and nested details may contain personal data.
  const reason = getOptString(response.body, 'error_reason') ?? getOptString(response.body, 'code')
  const suffix = reason != null && /^(?:Error[A-Z][a-zA-Z]{1,60}|[a-z]+(?:_[a-z]+)+)$/.test(reason) && reason.length <= 64
    ? ', ' + reason
    : ''
  throw new Error(`${step} failed (HTTP ${response.status}${suffix})`)
}

function sessionFrom (value: unknown, previous?: Session): Session {
  const token = getOptString(value, 'token') ?? previous?.token
  const identity = getOptString(value, 'identity_token') ?? previous?.identity
  const refresh = getOptString(value, 'refresh_token') ?? previous?.refresh
  if (!present(token) || !present(identity) || !present(refresh)) throw new Error('Incomplete COCA session')
  return { token, identity, refresh, privyAccess: getOptString(value, 'privy_access_token') ?? previous?.privyAccess }
}

async function coldAuth (email: string, background: boolean): Promise<Session> {
  if (background) throw new UserInteractionError()
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new InvalidPreferencesError('Enter your COCA email address.')
  const response = checked(await http.sendCode(email), 'Privy email request')
  if (get(response, 'ssoRedirectUrl') != null) throw new Error('COCA SSO is not supported')
  const code = await ui.readLine('Enter the sign-in code sent to your COCA email.', { inputType: 'numberPassword' })
  if (code == null || code.trim() === '') throw new InvalidOtpCodeError('A sign-in code is required.')
  const login = await http.verifyCode(email, code.trim())
  if (get(login.body, 'code') === 'invalid_credentials') throw new InvalidOtpCodeError('The sign-in code was rejected.')
  return sessionFrom(checked(login, 'Privy code verification'))
}

async function hotAuth (saved: Session): Promise<Session | null> {
  const response = await http.refresh(saved)
  if (get(response.body, 'code') === 'missing_or_invalid_token') return null
  const body = checked(response, 'Privy session refresh')
  switch (get(body, 'session_update_action')) {
    case 'clear': return null
    case 'ignore': return sessionFrom(body, saved)
    case 'set': return sessionFrom(body)
    default: throw new Error('Unexpected COCA refresh response')
  }
}

function isSession (value: unknown): value is Session {
  return ['token', 'refresh', 'identity'].every(key => present(getOptString(value, key))) &&
    (get(value, 'privyAccess') == null || typeof get(value, 'privyAccess') === 'string')
}

export async function login (saved: unknown, email: string, background: boolean, persist: (state: Session | null) => void): Promise<string> {
  let session = null
  if (isSession(saved)) {
    session = await hotAuth(saved)
    if (session == null) {
      console.debug('COCA session expired. Sign-in required.')
      persist(null)
    }
  }
  session ??= await coldAuth(typeof email === 'string' ? email.trim() : '', background)
  persist(session)
  const token = getOptString(checked(await http.authorize(session), 'Wirex user authorization'), 'access_token')
  if (!present(token)) throw new Error('Missing banking access token')
  return token
}

export async function fetchAccounts (token: string): Promise<Products> {
  const wallet = checked(await http.wallet(token), 'Wirex wallet request')
  const bankAccounts = getOptArray(checked(await http.bankAccounts(token), 'Wirex bank accounts request'), 'data')
  if (bankAccounts == null) throw new Error('Missing COCA bank accounts')
  return { wallet, bankAccounts }
}

// The shared feed has no date bounds. Filter on created_at in the converter after loading all pages.
export async function fetchTransactions (token: string, params: FetchParams): Promise<unknown[]> {
  const size = 50
  const records = new Map<string, unknown>()
  for (let page = 0; ; page++) {
    const data = getOptArray(checked(await http.activity(token, params.chain, page, size), 'Wirex activity request'), 'data')
    if (data == null) throw new Error('Missing COCA activity data')
    const before = records.size
    for (const item of data) {
      const id = getOptString(item, 'id')
      if (!present(id) || id.trim() === '') {
        console.warn('COCA skipped activity', 'Missing COCA activity ID')
        continue
      }
      if (!records.has(id)) records.set(id, item)
    }
    if (data.length < size) return Array.from(records.values())
    if (records.size === before) throw new Error('COCA activity pagination did not advance')
  }
}

export function walletSettings (preferences: Preferences): Wallet[] {
  const wallets: Wallet[] = []
  for (const network of Object.keys(networks) as Network[]) {
    const input = preferences[network]
    if (input == null || input.trim() === '') continue
    const base58 = network === 'tron' || network === 'solana'
    const pattern = network === 'tron' ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/ : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
    const addresses = input.split(',').map(entry => base58 ? entry.trim() : entry.trim().toLowerCase())
    for (const address of new Set(addresses)) {
      if (!(base58 ? pattern : /^0x[0-9a-f]{40}$/).test(address)) {
        throw new InvalidPreferencesError(`Enter a public ${networks[network].title} receive address from COCA Crypto.`)
      }
      wallets.push({ network, address })
    }
  }
  return wallets
}

export function wantsBanking (email: string | undefined, saved: unknown, wallets: Wallet[]): boolean {
  if (isSession(saved) || (email ?? '').trim() !== '') return true
  if (wallets.length === 0) throw new InvalidPreferencesError('Enter your COCA email or a public crypto receive address.')
  return false
}

export async function fetchWallets (wallets: Wallet[]): Promise<WalletResult[]> {
  const results: WalletResult[] = []
  for (const wallet of wallets) {
    results.push({ ...wallet, response: checked(await http.readWallet(wallet), 'Crypto balance request') })
  }
  return results
}
