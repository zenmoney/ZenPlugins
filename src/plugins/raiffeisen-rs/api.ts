import { isPlainObject } from 'lodash'
import { ui } from '../../common/ui'
import { InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError } from '../../errors'
import get from '../../types/get'
import { fetchAllAccounts, fetchAuthorization, fetchAuthorizationTypes, fetchOtpLogin, SessionExpiredError } from './fetchApi'
import { AccountBalanceResponse, Auth, Preferences } from './models'

type LoginMethod = 'password' | 'otp'

// Key of the "username + one-time code" login in GetAuthorizationTypesForLogin; its value is the appType of LoginOTPFont.
const OTP_AUTHORIZATION_TYPE = 'MTKRO'

export function parseAuth (raw: unknown): Auth | undefined {
  const cookie = get(raw, 'cookie')
  return typeof cookie === 'string' && cookie !== '' ? { cookie } : undefined
}

function getLoginMethod (preferences: Preferences): LoginMethod {
  // Connections created before the setting existed have no value and keep logging in with the password.
  const method = preferences.loginMethod ?? 'password'
  if (method === 'password' || method === 'otp') {
    return method
  }
  throw new InvalidPreferencesError('Choose the login method in the connection settings.')
}

// LoginOTPFont answers a rejected login/code pair with HTTP 400 and this code,
// "Nije pronađen korisnik sa unetim podacima." (observed for a wrong code on 2026-12-13).
const OTP_REJECTED_ERROR_CODE = 'Err_96024'

function assertOtpLoginSucceeded (status: number, body: unknown): void {
  if (status === 400 && get(body, 'ErrorCode') === OTP_REJECTED_ERROR_CODE) {
    throw new InvalidOtpCodeError('Incorrect or expired one-time code. Generate a new code in the Moja mBanka app and try again. If the error repeats, check the login in the connection settings.')
  }
  console.assert(status === 200, 'Unexpected Raiffeisen OTP login response', { status, errorCode: get(body, 'ErrorCode'), message: get(body, 'Message') })
  // The bank's web client completes the login only when LoginError is empty and no password change is required.
  const loginError = get(body, 'LoginError')
  console.assert(isPlainObject(loginError) && Object.keys(loginError as object).length === 0, 'Unexpected Raiffeisen OTP login error', { loginError })
  console.assert(get(body, 'PinMustBeChanged') === false, 'Raiffeisen requires a password change before login', { pinMustBeChanged: get(body, 'PinMustBeChanged') })
}

async function loginWithOtp (login: string): Promise<Auth> {
  const appType = get(await fetchAuthorizationTypes(), OTP_AUTHORIZATION_TYPE)
  console.assert(typeof appType === 'string' && appType !== '', 'Raiffeisen does not offer the one-time code login', { appType })

  const code = await ui.readLine('Enter the one-time code generated in the Moja mBanka app', { inputType: 'number' })
  const otp = code?.trim() ?? ''
  if (otp === '') {
    throw new InvalidOtpCodeError('The one-time code was not entered.')
  }

  const { status, body, cookie } = await fetchOtpLogin(login, otp, appType as string)
  assertOtpLoginSucceeded(status, body)
  console.assert(cookie !== '', 'Raiffeisen OTP login returned no session cookies')
  return { cookie }
}

/**
 * Returns a usable session together with the account balances.
 * Saved session cookies are reused while the bank accepts them (the web session expires after
 * 15 minutes without requests); a rejected session falls back to a login with the chosen method.
 */
export async function authenticateAndFetchAccounts (
  preferences: Preferences,
  saved: Auth | undefined,
  isInBackground: boolean,
  onAuth: (auth: Auth) => void
): Promise<{ auth: Auth, accounts: AccountBalanceResponse[] }> {
  if (saved !== undefined) {
    try {
      return { auth: saved, accounts: await fetchAllAccounts(saved) }
    } catch (error) {
      if (!(error instanceof SessionExpiredError)) {
        throw error
      }
      console.log('Saved Raiffeisen session was rejected, starting a new login')
    }
  }

  let auth: Auth
  if (getLoginMethod(preferences) === 'otp') {
    // A new code has to be generated and typed in by the user.
    if (isInBackground) {
      throw new UserInteractionError()
    }
    auth = await loginWithOtp(preferences.login)
  } else {
    const password = preferences.password ?? ''
    if (password === '') {
      throw new InvalidPreferencesError('Enter the internet banking password or choose the one-time code login method.')
    }
    auth = await fetchAuthorization(preferences.login, password)
  }
  onAuth(auth)
  return { auth, accounts: await fetchAllAccounts(auth) }
}
