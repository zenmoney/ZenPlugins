import { v4 as uuid } from 'uuid'
import { ui } from '../../common/ui'
import { InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError } from '../../errors'
import { getOptBoolean, getOptNumber, getOptString } from '../../types/get'
import {
  Auth, OperationStatus, Preferences, Session, Account as CredoAccount, Transaction as CredoTransaction
} from './models'
import {
  fetchAllAccounts,
  fetchProductTransactions,
  authInitiate,
  initiate2FA,
  authConfirm,
  isWebDeviceTrusted,
  initiateAddBindedDevice,
  confirmDeviceBinding
} from './fetchApi'

function isActiveSession (auth: unknown): auth is Auth {
  const token = getOptString(auth, 'accessToken')
  if (token === undefined || token === '') return false
  const parts = token.split('.')
  if (parts.length !== 3 || parts.includes('')) return false

  const payload = Buffer.from(parts[1], 'base64').toString()
  let claims: unknown
  try {
    claims = JSON.parse(payload)
  } catch (error) {
    if (error instanceof SyntaxError) return false
    throw error
  }
  const exp = getOptNumber(claims, 'exp')
  return exp !== undefined && Number.isFinite(exp) && exp > Date.now() / 1000
}

async function requestOtp (operationId: string, message: string, session?: Session): Promise<string> {
  await initiate2FA(operationId, session)
  const input = await ui.readLine(message, { inputType: 'numberPassword' })
  if (input === null || input.trim() === '') throw new InvalidOtpCodeError()
  return input.trim()
}

export async function login (preferences: Preferences, auth?: unknown, isInBackground = false, legacyDeviceId?: unknown): Promise<Session> {
  console.log('>>> Login')
  if (preferences.trustWebDevice !== undefined && typeof preferences.trustWebDevice !== 'boolean') {
    throw new InvalidPreferencesError('Check the trusted device setting.')
  }
  if (isActiveSession(auth)) return { auth }
  if (auth != null) {
    console.log('Saved Credo session expired or unusable; starting login')
  }

  if (typeof preferences.login !== 'string' || preferences.login.trim() === '' ||
    typeof preferences.password !== 'string' || preferences.password === '') {
    throw new InvalidPreferencesError('Enter your Credo login and password.')
  }

  // The public ID belongs to this connection. The bank decides whether to trust it.
  const savedId = getOptString(auth, 'webDeviceId') ?? legacyDeviceId
  const webDeviceId = typeof savedId === 'string' && savedId.trim() !== '' ? savedId : uuid()
  const { operationId, requires2FA } = await authInitiate(preferences, webDeviceId)
  if (requires2FA && isInBackground) throw new UserInteractionError()
  const otp = requires2FA ? await requestOtp(operationId, 'Enter OTP from Credo Bank SMS') : null
  const confirmed = await authConfirm(otp, operationId)
  console.assert(confirmed.webDeviceId === webDeviceId, 'Credo confirmed a different web profile')
  console.assert(isActiveSession(confirmed), 'Credo returned an unusable access token')
  if (getOptString(auth, 'webDeviceId') === webDeviceId && getOptBoolean(auth, 'registrationComplete') === true) {
    confirmed.registrationComplete = true
  }
  return { auth: confirmed }
}

export async function registerWebDevice (session: Session): Promise<Auth | undefined> {
  const id = getOptString(session.auth, 'webDeviceId')
  // Legacy sessions get their own profile on the next login. Never re-enrol a revoked device automatically.
  if (id === undefined || id === '' || session.auth.registrationComplete === true) return
  if (!await isWebDeviceTrusted(session, id)) {
    await bindWebDevice(session, id)
    console.assert(await isWebDeviceTrusted(session, id), 'Credo did not confirm trust for this web profile')
  }
  return { ...session.auth, registrationComplete: true }
}

async function bindWebDevice (session: Session, id: string): Promise<void> {
  const registration = await initiateAddBindedDevice(session, id)
  const operationId = getOptString(registration, 'operationId')
  const state = getOptString(registration, 'status')
  assert(operationId !== undefined && operationId !== '' && state === OperationStatus.pending &&
    getOptBoolean(registration, 'requires2FA') === true && getOptBoolean(registration, 'requiresAuthentification') === false,
  'Unsupported Credo device registration step', { state })
  const otp = await requestOtp(operationId, 'Enter the Credo SMS code to trust this ZenPlugins connection', session)
  await confirmDeviceBinding(session, operationId, otp)
}

export async function fetchAccounts (session: Session): Promise<CredoAccount[]> {
  return await fetchAllAccounts(session)
}

export async function fetchTransactions (session: Session, accountId: string, fromDate: Date): Promise<CredoTransaction[]> {
  return await fetchProductTransactions(accountId, session, fromDate)
}
