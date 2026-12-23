import fetchMock from 'fetch-mock'
import { login } from '../api'
import { ZPAPIError } from '../../../errors'

afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

// mail_inbound 285354, build 66. Initiate failed before issuing an operation ID.
// Keep the rejection fields only. This is not a confirmed password rejection.
it('reports a rejected Credo login initiation without accessing null challenge data', async () => {
  Object.assign(global, { ZenMoney: { getData: () => null } })
  fetchMock.post('https://mobileapp.mycredo.ge/api/Auth/Initiate', {
    status: 200,
    body: { data: null, state: 'BadRequest', errorCode: 'INVALID_INPUT_DATA' }
  })
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const failure: unknown = await login({ login: 'test-login-sentinel', password: 'test-password-sentinel' }).catch((e: unknown) => e)
  expect(failure).toBeInstanceOf(Error)
  expect(failure).not.toBeInstanceOf(ZPAPIError)
  expect(failure).toHaveProperty('message', expect.stringContaining('INVALID_INPUT_DATA'))
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).toContain('BadRequest')
  expect(logs).not.toContain('test-login-sentinel')
  expect(logs).not.toContain('test-password-sentinel')
})
