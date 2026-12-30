import fetchMock from 'fetch-mock'
import { login } from '../api'

afterEach(() => { fetchMock.restore() })

// Browser runner, COCA Android 3.15.0 protocol, 2026-12-30. Projected passwordless/init failure.
it('identifies the Privy email step on a rejected origin without reporting credentials or saving a session', async () => {
  const persist = jest.fn()
  fetchMock.post('https://auth.privy.io/api/v1/passwordless/init', {
    status: 403, body: { error: 'Must specify origin', code: 'missing_origin' }
  })
  await expect(login(null, 'user@example.invalid', false, persist)).rejects.toThrow(
    /^Privy email request failed \(HTTP 403, missing_origin\)$/
  )
  expect(persist).not.toHaveBeenCalled()
})
