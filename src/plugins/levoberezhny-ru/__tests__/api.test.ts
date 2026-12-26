import fetchMock from 'fetch-mock'
import { fetchAccounts, fetchTransactions, login } from '../api'
import { Auth, Session } from '../models'
import { readLoginForm, request, requestJson } from '../fetchApi'
import { InvalidLoginOrPasswordError, UserInteractionError, ZPAPIError } from '../../../errors'

const base = 'https://bl-online.nskbl.ru'
const info = base + '/mobileService/3.0/json/loginInfo'
const tape = base + '/mobileService/3.0/json/pfmTape'
const page = base + '/auth-clustered/realms/mdse_multi/protocol/openid-connect/auth?state=state-secret'
const action = base + '/auth-clustered/realms/mdse_multi/login-actions/authenticate?session_code=code-secret'
const preferences = { login: 'login-secret', password: 'password-secret' }
const saved: Auth = { cookieHeader: 'SESSION=cookie-secret', fingerprint: 'model-device' }
// Observed loginInfo response: Bootloader session 650a4e43-ed94-477e-a1da-be6ee1e89331,
// 2026-11-22, event 43. Public maintenance notice, no customer/session data.
// Session a96f03a7 repeated the notice with the script header. Read-only requests
// using that session then observed: script notice -> ordinary notice -> ordinary success.
// Browser reqids 329/337 confirm ordinary notice -> ordinary success on Continue.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const maintenanceWarning = require('./fixtures/login-maintenance-warning.json') as { response: { result: number, object: unknown } }
// Observed loginInfo response: Bootloader session 1eecb92d-27d9-4223-8982-7fc1382587c0,
// 2026-12-26, event 22. Public maintenance notice omitting params, no customer/session data.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const maintenanceWarningWithoutParams = require('./fixtures/login-maintenance-warning-without-params.json') as { response: { result: number, object: unknown } }
const ok = (object: unknown): { response: { result: number, object: unknown } } => ({ response: { result: 0, object } })

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

// These synthetic responses model sequencing/security invariants, not bank fixture coverage.
describe('[model] authorization lifecycle', () => {
  it('preserves a working session despite changed preferences and persists a rotation immediately', async () => {
    fetchMock.post(info, { headers: { 'Set-Cookie': 'SESSION=rotated-secret' }, body: ok({}) })
    const persist = jest.fn()
    const session = await login({ login: '', password: '' }, saved, true, persist)
    expect(session.cookieHeader).toBe('SESSION=rotated-secret')
    expect(persist).toHaveBeenCalledWith({
      ...saved,
      cookieHeader: 'SESSION=rotated-secret',
      cookies: [{ name: 'SESSION', value: 'rotated-secret', path: '/', expires: null }]
    })
    expect(fetchMock.calls(info)).toHaveLength(1)
  })

  it('propagates a transport failure without cold login or overwriting confirmed state', async () => {
    const error = new Error('Model transport failure')
    fetchMock.post(info, { throws: error })
    const persist = jest.fn()
    await expect(login(preferences, saved, false, persist)).rejects.toBe(error)
    expect(fetchMock.calls(info)).toHaveLength(1)
    expect(persist).not.toHaveBeenCalled()
    expect(saved.cookieHeader).toBe('SESSION=cookie-secret')
  })

  it('stops before opening a cold login page in the background', async () => {
    fetchMock.post(info, { result: 33, object: { redirectUrl: page } })
    await expect(login(preferences, undefined, true, jest.fn())).rejects.toBeInstanceOf(UserInteractionError)
    expect(fetchMock.calls(info)).toHaveLength(1)
  })

  it('continues past the observed maintenance notice after form login without exposing secrets', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action.replace(/&/g, '&amp;')}"><input type="hidden" name="fingerprint" value=""/></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/login/' } })
    fetchMock.get(base + '/login/', '<html>completion</html>')
    fetchMock.postOnce(info, maintenanceWarning, { overwriteRoutes: false })
    fetchMock.postOnce(info, maintenanceWarning, { overwriteRoutes: false })
    fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=completed-secret' }, body: ok({}) }, { overwriteRoutes: false })
    const persist = jest.fn()
    await login(preferences, undefined, false, persist)
    expect(persist).toHaveBeenCalledTimes(1)
    expect(fetchMock.calls(info)).toHaveLength(4)
    const loginRequests = fetchMock.calls(info)
    expect(loginRequests[1][1]?.headers).toHaveProperty('X-Login-Script-Request', 'true')
    expect(loginRequests[2][1]?.headers).not.toHaveProperty('X-Login-Script-Request')
    expect(loginRequests[3][1]?.headers).not.toHaveProperty('X-Login-Script-Request')
    const fields = new URLSearchParams(String(fetchMock.lastOptions(action)?.body))
    expect(fields.get('fsitecode')).toBe('nskbl')
    expect(fields.get('username')).toBe(preferences.login)
    expect(fields.get('password')).toBe(preferences.password)
    const logs = JSON.stringify(debug.mock.calls)
    for (const secret of ['login-secret', 'password-secret', 'state-secret', 'code-secret', 'completed-secret']) {
      expect(logs).not.toContain(secret)
    }
    expect(logs).toContain('302')
    expect(logs).toContain('/mobileService/3.0/json/loginInfo')
  })

  it('continues past the observed maintenance notice when params is omitted', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action.replace(/&/g, '&amp;')}"><input type="hidden" name="fingerprint" value=""/></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/priv/home' } })
    fetchMock.get(base + '/priv/home', '<html>completion</html>')
    fetchMock.postOnce(info, maintenanceWarningWithoutParams, { overwriteRoutes: false })
    fetchMock.postOnce(info, maintenanceWarningWithoutParams, { overwriteRoutes: false })
    fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=completed-secret' }, body: ok({}) }, { overwriteRoutes: false })
    const persist = jest.fn()
    await login(preferences, undefined, false, persist)
    expect(persist).toHaveBeenCalledTimes(1)
    expect(fetchMock.calls(info)).toHaveLength(4)
    const loginRequests = fetchMock.calls(info)
    expect(loginRequests[1][1]?.headers).toHaveProperty('X-Login-Script-Request', 'true')
    expect(loginRequests[2][1]?.headers).not.toHaveProperty('X-Login-Script-Request')
    expect(loginRequests[3][1]?.headers).not.toHaveProperty('X-Login-Script-Request')
    const logs = JSON.stringify(debug.mock.calls)
    for (const secret of ['login-secret', 'password-secret', 'state-secret', 'code-secret', 'completed-secret']) {
      expect(logs).not.toContain(secret)
    }
  })

  it('continues past multiple single-action login warnings regardless of code, params, or button title', async () => {
    // [model] Matches single-action warnings in the web client when no agreement checkbox is required.
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action.replace(/&/g, '&amp;')}"></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/priv/home' } })
    fetchMock.get(base + '/priv/home', '<html>completion</html>')
    fetchMock.postOnce(info, {
      response: {
        result: 5,
        object: {
          warnings: [
            {
              code: 12,
              message: 'First informational notice',
              params: { noticeId: '1' },
              buttons: [
                { type: 'PROCEED', title: 'OK', titleLocale: 'Понятно' }
              ]
            },
            {
              code: 5,
              message: 'Second informational notice',
              buttons: [{ type: 'PROCEED', title: 'CONTINUE', titleLocale: 'Продолжить' }]
            }
          ]
        }
      }
    }, { overwriteRoutes: false })
    fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=completed-secret' }, body: ok({}) }, { overwriteRoutes: false })
    const persist = jest.fn()
    await login(preferences, undefined, false, persist)
    expect(persist).toHaveBeenCalledTimes(1)
    expect(fetchMock.calls(info)).toHaveLength(3)
    expect(fetchMock.calls(info)[1][1]?.headers).toHaveProperty('X-Login-Script-Request', 'true')
    expect(fetchMock.calls(info)[2][1]?.headers).not.toHaveProperty('X-Login-Script-Request')
  })

  it('keeps a multi-button warning with cancel and proceed choices reportable', async () => {
    // [model] Verify choice dialogs without checkboxes never auto-proceed.
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action.replace(/&/g, '&amp;')}"></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/priv/home' } })
    fetchMock.get(base + '/priv/home', '<html>completion</html>')
    fetchMock.postOnce(info, {
      response: {
        result: 5,
        object: {
          warnings: [
            {
              code: 5,
              message: 'Choice notice',
              buttons: [
                { type: 'CANCEL', title: 'CANCEL', titleLocale: 'Отмена' },
                { type: 'PROCEED', title: 'OK', titleLocale: 'Принять' }
              ]
            }
          ]
        }
      }
    }, { overwriteRoutes: false })
    const persist = jest.fn()
    const error = await login(preferences, undefined, false, persist).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(fetchMock.calls(info)).toHaveLength(2)
    expect(persist).not.toHaveBeenCalled()
    const message = (error as Error).message
    expect(message).toContain('hasCheckboxes: false')
    expect(message).toContain('CANCEL')
    expect(message).toContain('PROCEED')
  })

  it('keeps a warning requiring agreement checkboxes reportable and includes only sanitized loginInfo metadata', async () => {
    // [model] Verify warnings with checkboxes never auto-proceed and assertions exclude secrets/PII.
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action.replace(/&/g, '&amp;')}"></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/priv/home' } })
    fetchMock.get(base + '/priv/home', '<html>completion</html>')
    fetchMock.postOnce(info, {
      response: {
        result: 5,
        object: {
          user: { phone: '+79001234567' },
          session: 'session-secret',
          warnings: [
            {
              code: 5,
              message: 'Customer-name-secret +79001234567',
              params: { token: 'param-secret' },
              checkboxes: [{ label: 'Customer-agreement-secret' }],
              buttons: [{ type: 'PROCEED', title: 'CONTINUE', titleLocale: 'Продолжить' }]
            }
          ]
        }
      }
    }, { overwriteRoutes: false })
    const persist = jest.fn()
    const error = await login(preferences, undefined, false, persist).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(fetchMock.calls(info)).toHaveLength(2)
    expect(persist).not.toHaveBeenCalled()
    const message = (error as Error).message
    expect(message).toContain('Bank login incomplete')
    expect(message).toContain('responseResult: 5')
    expect(message).toContain('hasCheckboxes: true')
    expect(message).toContain('hasMessage: true')
    expect(message).toContain('hasParams: true')
    expect(message).toContain('PROCEED')
    for (const secret of ['Customer-agreement-secret', 'Customer-name-secret', '+79001234567', 'param-secret', 'session-secret']) {
      expect(message).not.toContain(secret)
    }
  })

  it('keeps a blocking warning without a proceed button reportable', async () => {
    // [model] Verify non-proceedable result=5 warnings stop without retrying loginInfo.
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action.replace(/&/g, '&amp;')}"></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/priv/home' } })
    fetchMock.get(base + '/priv/home', '<html>completion</html>')
    fetchMock.postOnce(info, {
      response: {
        result: 5,
        object: {
          warnings: [
            {
              code: 5,
              message: 'Blocking notice',
              buttons: [{ type: 'CANCEL', title: 'CLOSE', titleLocale: 'Закрыть' }]
            }
          ]
        }
      }
    }, { overwriteRoutes: false })
    const persist = jest.fn()
    const error = await login(preferences, undefined, false, persist).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(fetchMock.calls(info)).toHaveLength(2)
    expect(persist).not.toHaveBeenCalled()
    const message = (error as Error).message
    expect(message).toContain('hasCheckboxes: false')
    expect(message).toContain('CANCEL')
  })

  it('does not start cold login or persist auth when the observed notice repeats', async () => {
    fetchMock.post(info, maintenanceWarning)
    const persist = jest.fn()
    const error = await login(preferences, saved, false, persist).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(fetchMock.calls(info)).toHaveLength(3)
    expect(persist).not.toHaveBeenCalled()
  })

  it('stops notice continuation as soon as ordinary loginInfo confirms the saved session', async () => {
    fetchMock.postOnce(info, maintenanceWarning)
    fetchMock.postOnce(info, ok({}), { overwriteRoutes: false })
    const persist = jest.fn()
    await login(preferences, saved, true, persist)
    expect(fetchMock.calls(info)).toHaveLength(2)
    expect(fetchMock.lastOptions(info)?.headers).not.toHaveProperty('X-Login-Script-Request')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('propagates a transport failure during notice continuation without persisting auth', async () => {
    // [model] Inject a transport failure after the observed notice.
    const error = new Error('Model continuation transport failure')
    fetchMock.postOnce(info, maintenanceWarning)
    fetchMock.postOnce(info, { throws: error }, { overwriteRoutes: false })
    const persist = jest.fn()
    await expect(login(preferences, saved, true, persist)).rejects.toBe(error)
    expect(fetchMock.calls(info)).toHaveLength(2)
    expect(persist).not.toHaveBeenCalled()
  })

  it('falls back to interactive input when credential preferences are undefined or empty', async () => {
    const readLine = jest.fn()
      .mockResolvedValueOnce('interactive-user')
      .mockResolvedValueOnce('interactive-pass')
    Object.assign(global, { ZenMoney: { readLine } })
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action}"></form>`)
    fetchMock.post(action, { status: 302, headers: { Location: '/login/' } })
    fetchMock.get(base + '/login/', '<html>completion</html>')
    fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=completed-secret' }, body: ok({}) }, { overwriteRoutes: false })
    const persist = jest.fn()
    await login({}, undefined, false, persist)
    expect(readLine).toHaveBeenCalledTimes(2)
    const fields = new URLSearchParams(String(fetchMock.lastOptions(action)?.body))
    expect(fields.get('username')).toBe('interactive-user')
    expect(fields.get('password')).toBe('interactive-pass')
  })

  it('extracts form action only from the opening tag and scopes hidden fields', () => {
    const html = '<form id="kc-form-login" action="/auth/realms/login-action"><button action="/unexpected/nested">Submit</button><input type="hidden" name="scope-field" value="scoped-val"/></form><input type="hidden" name="outside" value="outside-val"/>'
    const form = readLoginForm(html, base)
    expect(form?.action).toBe(base + '/auth/realms/login-action')
    expect(form?.fields).toEqual({ 'scope-field': 'scoped-val' })
  })

  it('attaches X-Login-Script-Request header exclusively to loginInfo requests', async () => {
    fetchMock.post(info, ok({}))
    fetchMock.post(base + '/mobileService/3.0/json/getMyFinancesPage', ok({}))
    fetchMock.post(tape, ok({}))

    await requestJson(saved, 'loginInfo')
    expect(fetchMock.lastOptions(info)?.headers).toMatchObject({
      'X-Login-Script-Request': 'true'
    })

    await requestJson(saved, 'getMyFinancesPage')
    expect(fetchMock.lastOptions(base + '/mobileService/3.0/json/getMyFinancesPage')?.headers).not.toHaveProperty('X-Login-Script-Request')

    await requestJson(saved, 'pfmTape')
    expect(fetchMock.lastOptions(tape)?.headers).not.toHaveProperty('X-Login-Script-Request')
  })

  it('keeps trusted-device cookies and drops stale JSESSIONID on /mobileService when reaching the credential form', async () => {
    const staleAction = action + '&attempt=stale'
    const staleSaved = {
      cookieHeader: '',
      cookies: [
        { name: 'SRWSID', value: 'stale-mobile', path: '/', expires: null },
        { name: 'JSESSIONID', value: 'stale-java-session', path: '/mobileService', expires: null },
        { name: 'JSESSIONID', value: 'sso-java-session', path: '/auth-clustered/realms/mdse_multi/', expires: null },
        { name: 'instanceId', value: 'trusted-device', path: '/', expires: null },
        { name: 'session-cookie', value: 'trusted-session', path: '/', expires: null },
        { name: 'KEYCLOAK_SESSION', value: 'stale-sso', path: '/auth-clustered/realms/mdse_multi/', expires: null }
      ],
      fingerprint: 'model-device'
    }
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, {
      headers: { 'Set-Cookie': 'KEYCLOAK_SESSION=; Max-Age=0; Path=/auth-clustered/realms/mdse_multi/' },
      body: `<form id="kc-form-login" action="${staleAction.replace(/&/g, '&amp;')}"></form>`
    })
    fetchMock.post(staleAction, { status: 302, headers: { Location: '/priv/home' } })
    fetchMock.get(base + '/priv/home', '<html>completion</html>')
    fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=completed-secret' }, body: ok({}) }, { overwriteRoutes: false })

    const persist = jest.fn()
    await login(preferences, staleSaved, false, persist)

    expect(fetchMock.calls(staleAction)).toHaveLength(1)
    expect(fetchMock.calls(info)).toHaveLength(2)
    expect(fetchMock.lastOptions(staleAction)?.headers).toMatchObject({
      Cookie: 'JSESSIONID=sso-java-session; SRWSID=stale-mobile; instanceId=trusted-device; session-cookie=trusted-session'
    })
    expect(String(fetchMock.lastOptions(staleAction)?.headers)).not.toContain('stale-sso')
    expect(String(fetchMock.lastOptions(staleAction)?.headers)).not.toContain('stale-java-session')
    expect(String(fetchMock.lastOptions(info)?.headers)).not.toContain('stale-java-session')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('rejects an external authorization destination before sending cookies', async () => {
    fetchMock.post(info, { result: 33, object: { redirectUrl: 'https://example.org/login' } })
    await expect(login(preferences, saved, false, jest.fn())).rejects.toThrow('Unsafe bank redirect')
    expect(fetchMock.calls(info)).toHaveLength(1)
  })

  it('keeps unknown authorization states reportable', async () => {
    fetchMock.post(info, { response: { result: 999 } })
    const error = await login(preferences, saved, false, jest.fn()).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })

  it('records only additional form structure and stops before a misleading completion request', async () => {
    // [model] This tests redaction and sequencing, not the bank's OTP field format.
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
    fetchMock.get(page, `<form id="kc-form-login" action="${action}"></form>`)
    fetchMock.post(action, `<form method="post" action="${action}&amp;execution=challenge-secret">
      <label>Customer-name-secret +79001234567</label>
      <input name="session" type="hidden" value="hidden-secret"/>
      <input name="model-code" type="text" autocomplete="one-time-code" value="123456"/>
      <button name="confirm" type="submit">Confirm</button>
    </form>`)
    const persist = jest.fn()
    await expect(login(preferences, undefined, false, persist)).rejects.toThrow('Additional bank login form detected')
    expect(fetchMock.calls(info)).toHaveLength(1)
    expect(persist).not.toHaveBeenCalled()
    expect(debug).toHaveBeenCalledWith('Levoberezhny additional login form schema', [{
      method: 'POST',
      actionPath: '/auth-clustered/realms/mdse_multi/login-actions/authenticate',
      inputs: [
        { name: 'session', type: 'hidden', autocomplete: '' },
        { name: 'model-code', type: 'text', autocomplete: 'one-time-code' },
        { name: 'confirm', type: 'submit', autocomplete: '' }
      ]
    }])
    const logs = JSON.stringify(debug.mock.calls)
    for (const secret of ['hidden-secret', '123456', 'Customer-name-secret', '+79001234567', 'challenge-secret', 'password-secret', 'code-secret']) {
      expect(logs).not.toContain(secret)
    }
  })
})

describe('[model] history completeness', () => {
  const session = (): Session => ({ ...saved, persist: jest.fn() })
  const items = Array.from({ length: 50 }, (_, index) => ({ id: index + 1 }))
  const from = new Date('2026-09-01T00:00:00+03:00')
  const to = new Date('2026-09-30T23:59:59+03:00')

  it('requests account-level history and retains distinct boundary records', async () => {
    fetchMock.postOnce(tape, ok({ operations: items }))
    fetchMock.postOnce(tape, ok({ operations: [{ id: 49 }, { id: 50 }, { id: 51 }] }), { overwriteRoutes: false })
    const result = await fetchTransactions(session(), { accountId: 'model-account' }, from, to)
    expect(result).toEqual([...items, { id: 51 }])
    const calls = fetchMock.calls(tape)
    expect(new URLSearchParams(String(calls[0][1]?.body)).get('product')).toBe('AC_model-account')
    expect(new URLSearchParams(String(calls[1][1]?.body)).get('lastOperationId')).toBe('49')
  })

  it('rejects a repeated full page rather than silently returning partial history', async () => {
    fetchMock.post(tape, ok({ operations: items }))
    await expect(fetchTransactions(session(), { accountId: 'model-account' }, from, to)).rejects.toThrow('did not advance')
  })

  it('propagates a later page failure after persisting an earlier cookie rotation', async () => {
    const error = new Error('Model second-page failure')
    const current = session()
    fetchMock.postOnce(tape, { headers: { 'Set-Cookie': 'SESSION=rotated-secret' }, body: ok({ operations: items }) })
    fetchMock.postOnce(tape, { throws: error }, { overwriteRoutes: false })
    await expect(fetchTransactions(current, { accountId: 'model-account' }, from, to)).rejects.toBe(error)
    expect(current.persist).toHaveBeenCalledWith({
      ...saved,
      cookieHeader: 'SESSION=rotated-secret',
      cookies: [{ name: 'SESSION', value: 'rotated-secret', path: '/', expires: null }]
    })
  })
})

it('fetches schedules for closed consumer loans and active mortgage products', async () => {
  // Complete loanList loan objects and schedule responses from 2026-11-03,
  // sanitized in fixtures/loans.json. Account graph came from the same capture.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const source = require('./fixtures/accounts.json') as { accounts: unknown[] }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const loans = require('./fixtures/loans.json') as Array<{ loan: unknown, schedule: unknown }>
  // Full sanitized loan object and schedule captured 2026-11-05.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mortgage = require('./fixtures/active-mortgage.json') as { loan: unknown, schedule: unknown }
  const mortgageProduct = {
    ...(mortgage.loan as Record<string, unknown>),
    productName: 'ЛББ_Ипотечный стандарт',
    loanPurpose: 'Кредит на приобретение жилья'
  }
  const compatibleActiveConsumer = {
    ...(mortgage.loan as Record<string, unknown>),
    id: 830001,
    productName: 'ЛББ. Действующий потребительский кредит',
    loanPurpose: 'Потребительский кредит'
  }
  const activeMortgage = { loan: mortgageProduct, schedule: mortgage.schedule }
  const activeConsumer = { loan: compatibleActiveConsumer, schedule: mortgage.schedule }
  const activeLoans = [activeMortgage, activeConsumer]
  const supported = [...loans, ...activeLoans]
  fetchMock.post(base + '/mobileService/3.0/json/getMyFinancesPage', ok({
    accounts: { accounts: source.accounts, savingAccounts: [] },
    loanList: { loans: supported.map(item => item.loan) },
    depositList: { deposits: [] }
  }))
  const endpoint = base + '/mobileService/3.0/json/getCreditSchedule'
  fetchMock.post(endpoint, (url, options) => {
    const id = new URLSearchParams(String(options?.body)).get('loanId')
    return ok(supported.find(item => String((item.loan as { id: number }).id) === id)?.schedule)
  })
  const persist = jest.fn()
  expect(await fetchAccounts({ ...saved, persist }, {
    fromDate: new Date('2026-01-01T00:00:00+03:00'),
    includeClosedBeforeStartDate: false,
    syncedLoanIds: []
  })).toEqual({ accounts: source.accounts, deposits: [], loans: activeLoans })
  expect(fetchMock.calls(endpoint).map(([, options]) => new URLSearchParams(String(options?.body)).get('loanId'))).toEqual(['820001', '830001'])

  expect(await fetchAccounts({ ...saved, persist }, {
    fromDate: new Date('2026-01-01T00:00:00+03:00'),
    includeClosedBeforeStartDate: false,
    syncedLoanIds: ['LN_810002']
  })).toEqual({ accounts: source.accounts, deposits: [], loans: [loans[0], ...activeLoans] })
  expect(fetchMock.calls(endpoint).map(([, options]) => new URLSearchParams(String(options?.body)).get('loanId'))).toEqual(['820001', '830001', '810002', '820001', '830001'])

  expect(await fetchAccounts({ ...saved, persist }, {
    // Exact observed closeDate of loan 810002: equality remains in scope.
    fromDate: new Date(1678122000000),
    includeClosedBeforeStartDate: false,
    syncedLoanIds: []
  })).toEqual({ accounts: source.accounts, deposits: [], loans: [loans[0], ...activeLoans] })
  expect(fetchMock.calls(endpoint).map(([, options]) => new URLSearchParams(String(options?.body)).get('loanId'))).toEqual(['820001', '830001', '810002', '820001', '830001', '810002', '820001', '830001'])

  expect(await fetchAccounts({ ...saved, persist }, {
    fromDate: new Date('2026-01-01T00:00:00+03:00'),
    includeClosedBeforeStartDate: true,
    syncedLoanIds: []
  })).toEqual({ accounts: source.accounts, deposits: [], loans: supported })
  expect(fetchMock.calls(endpoint).map(([, options]) => new URLSearchParams(String(options?.body)).get('loanId'))).toEqual(['820001', '830001', '810002', '820001', '830001', '810002', '820001', '830001', '810002', '810001', '820001', '830001'])
})

it('[model] keeps a known mortgage discoverable after the bank closes it', async () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const source = require('./fixtures/accounts.json') as { accounts: unknown[] }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mortgage = require('./fixtures/active-mortgage.json') as { loan: Record<string, unknown>, schedule: unknown }
  const closedLoan = { ...mortgage.loan, closeDate: mortgage.loan.maturityDate, closeDateS: mortgage.loan.maturityDateS }
  fetchMock.post(base + '/mobileService/3.0/json/getMyFinancesPage', ok({
    accounts: { accounts: source.accounts, savingAccounts: [] },
    loanList: { loans: [closedLoan] },
    depositList: { deposits: [] }
  }))
  const endpoint = base + '/mobileService/3.0/json/getCreditSchedule'
  fetchMock.post(endpoint, ok(mortgage.schedule))
  const persist = jest.fn()
  const options = { fromDate: new Date('2041-01-01T00:00:00+03:00'), includeClosedBeforeStartDate: false }
  expect(await fetchAccounts({ ...saved, persist }, { ...options, syncedLoanIds: [] })).toEqual({ accounts: source.accounts, deposits: [], loans: [] })
  expect(fetchMock.calls(endpoint)).toHaveLength(0)
  expect(await fetchAccounts({ ...saved, persist }, { ...options, syncedLoanIds: ['LN_820001'] })).toEqual({
    accounts: source.accounts,
    deposits: [],
    loans: [{ loan: closedLoan, schedule: mortgage.schedule }]
  })
  expect(fetchMock.calls(endpoint)).toHaveLength(1)
})

it('[model] returns a loan without requesting a schedule when the bank marks it unavailable', async () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mortgage = require('./fixtures/active-mortgage.json') as { loan: Record<string, unknown> }
  const loan = { ...mortgage.loan, hasSchedule: false }
  fetchMock.post(base + '/mobileService/3.0/json/getMyFinancesPage', ok({
    accounts: { accounts: [], savingAccounts: [] },
    loanList: { loans: [loan] },
    depositList: { deposits: [] }
  }))
  const endpoint = base + '/mobileService/3.0/json/getCreditSchedule'
  expect(await fetchAccounts({ ...saved, persist: jest.fn() }, {
    fromDate: new Date('2026-01-01T00:00:00+03:00'),
    includeClosedBeforeStartDate: false,
    syncedLoanIds: []
  })).toEqual({ accounts: [], deposits: [], loans: [{ loan, schedule: null }] })
  expect(fetchMock.calls(endpoint)).toHaveLength(0)
})

it('[model] persists authenticated cookie rotation before subsequent product validation fails', async () => {
  // Model a business/schema failure after an authenticated envelope, not a bank error code.
  fetchMock.post(base + '/mobileService/3.0/json/getMyFinancesPage', {
    headers: { 'Set-Cookie': 'SESSION=rotated-secret' },
    body: ok({})
  })
  const persist = jest.fn()
  await expect(fetchAccounts({ ...saved, persist }, {
    fromDate: new Date('2026-01-01T00:00:00+03:00'),
    includeClosedBeforeStartDate: false,
    syncedLoanIds: []
  })).rejects.toThrow('Missing bank accounts')
  expect(persist).toHaveBeenCalledWith({
    ...saved,
    cookieHeader: 'SESSION=rotated-secret',
    cookies: [{ name: 'SESSION', value: 'rotated-secret', path: '/', expires: null }]
  })
})

// [model] Existing bank-provided SSO redirects must be tried before prompting.
it('[model] restores a saved SSO session without credentials, including in background', async () => {
  fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
  fetchMock.get(page, { status: 302, headers: { Location: '/priv/home' } })
  fetchMock.get(base + '/priv/home', '<html>authenticated completion</html>')
  fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=renewed-model' }, body: ok({}) }, { overwriteRoutes: false })
  const persist = jest.fn()
  await expect(login({ login: '', password: '' }, saved, true, persist)).resolves.toMatchObject({ cookieHeader: 'SESSION=renewed-model' })
  expect(persist).toHaveBeenCalledTimes(1)
  expect(fetchMock.calls(action)).toHaveLength(0)
})

it('[model] renews an expired saved session in background with stored credentials when no challenge follows', async () => {
  fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
  fetchMock.get(page, `<form id="kc-form-login" action="${action}"></form>`)
  fetchMock.post(action, { status: 302, headers: { Location: '/priv/home' } })
  fetchMock.get(base + '/priv/home', '<html>authenticated completion</html>')
  fetchMock.postOnce(info, { headers: { 'Set-Cookie': 'SESSION=background-renewed-model' }, body: ok({}) }, { overwriteRoutes: false })
  const persist = jest.fn()
  await expect(login(preferences, saved, true, persist)).resolves.toMatchObject({ cookieHeader: 'SESSION=background-renewed-model' })
  const fields = new URLSearchParams(String(fetchMock.lastOptions(action)?.body))
  expect(fields.get('username')).toBe(preferences.login)
  expect(fields.get('password')).toBe(preferences.password)
  expect(fetchMock.calls(action)).toHaveLength(1)
  expect(fetchMock.calls(info)).toHaveLength(2)
  expect(persist).toHaveBeenCalledTimes(1)
})

it('[model] stops at the credential form in background when stored credentials are unavailable', async () => {
  fetchMock.post(info, { result: 33, object: { redirectUrl: page } })
  fetchMock.get(page, `<form id="kc-form-login" action="${action}"></form>`)
  const persist = jest.fn()
  await expect(login({ login: '', password: '' }, saved, true, persist)).rejects.toBeInstanceOf(UserInteractionError)
  expect(fetchMock.calls(action)).toHaveLength(0)
  expect(persist).not.toHaveBeenCalled()
})

// [model] HTTP cookie deletion must not leave a revoked SSO cookie in the header.
it('[model] removes explicitly expired cookies while keeping other session cookies', async () => {
  const current = { cookieHeader: 'SSO=old-model; SESSION=keep-model', fingerprint: 'model-device' }
  fetchMock.get(base + '/cookie-model', {
    headers: { 'Set-Cookie': 'SSO=; Max-Age=0; Path=/' }, body: ''
  })
  await request(current, base + '/cookie-model')
  expect(current.cookieHeader).toBe('SESSION=keep-model')
})

it('[model] sends mobile and Keycloak cookies only on their own paths', async () => {
  const current: Auth = {
    cookieHeader: '',
    fingerprint: 'model-device',
    cookies: [
      { name: 'MOBILE', value: 'mobile-secret', path: '/mobileService/', expires: null },
      { name: 'KEYCLOAK_SESSION', value: 'keycloak-secret', path: '/auth-clustered/realms/mdse_multi/', expires: null }
    ]
  }
  const mobile = base + '/mobileService/3.0/json/model'
  const keycloak = base + '/auth-clustered/realms/mdse_multi/protocol/openid-connect/auth'
  fetchMock.get(mobile, { body: '' })
  fetchMock.get(keycloak, { body: '' })
  await request(current, mobile)
  await request(current, keycloak)
  expect(fetchMock.lastOptions(mobile)?.headers).toMatchObject({ Cookie: 'MOBILE=mobile-secret' })
  expect(fetchMock.lastOptions(keycloak)?.headers).toMatchObject({ Cookie: 'KEYCLOAK_SESSION=keycloak-secret' })
})

it('[model] keeps an unavailable bank response reportable and preserves confirmed auth', async () => {
  fetchMock.post(info, { status: 503, body: 'model maintenance response' })
  const persist = jest.fn()
  const error = await login(preferences, saved, false, persist).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ZPAPIError)
  expect(persist).not.toHaveBeenCalled()
  expect(saved.cookieHeader).toBe('SESSION=cookie-secret')
})

it('reports the observed repeated credential form as an invalid login or password', async () => {
  const html = `<form id="kc-form-login" action="${action}"></form>`
  fetchMock.postOnce(info, { result: 33, object: { redirectUrl: page } })
  fetchMock.get(page, html)
  fetchMock.post(action, html)
  const persist = jest.fn()
  const error = await login(preferences, saved, false, persist).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(InvalidLoginOrPasswordError)
  expect((error as InvalidLoginOrPasswordError).message).toBe('Неверный логин или пароль интернет-банка Левобережного.')
  expect(fetchMock.calls(action)).toHaveLength(1)
  expect(persist).not.toHaveBeenCalled()
})
