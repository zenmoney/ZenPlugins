import fetchMock from 'fetch-mock'
import { TemporaryError, ZPAPIError } from '../../../errors'

jest.mock('../config', () => ({}), { virtual: true })
const { fetchAccounts, fetchTransactions } = jest.requireActual<{
  fetchAccounts: (auth: { accessToken: string }, company: { inn: string }) => Promise<unknown[]>
  fetchTransactions: (auth: { accessToken: string }, company: { inn: string }, account: { id: string }, from: Date, to: Date) => Promise<unknown[]>
}>('../api')

afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

const accountsUrl = 'https://business.tinkoff.ru/openapi/api/v4/bank-accounts'

it('explains how to restore permission when the token lacks the account list scope', async () => {
  // Report 268070, build 147. Only the status, error code and message determine the action.
  fetchMock.getOnce(accountsUrl, {
    status: 403,
    body: {
      errorCode: 'FORBIDDEN',
      errorMessage: 'Нет доступов (скопов) для совершения операции. Перевыпустите токен в личном кабинете Т-Банк Бизнеса с доступами: opensme/inn/[{inn}]/kpp/[{kpp}]/bank-accounts/get'
    }
  })
  const error: unknown = await fetchAccounts({ accessToken: 'model-token' }, { inn: 'model-inn' }).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(TemporaryError)
  expect(error).toHaveProperty('message', expect.stringContaining('Перевыпустите токен'))
})

it('reports an unexpected account list failure before iterating products', async () => {
  // Report 256144, build 146. Omit the incident ID from the account error.
  fetchMock.getOnce(accountsUrl, {
    status: 500,
    body: { errorCode: 'INTERNAL_ERROR', errorMessage: 'Непредвиденная ошибка. Попробуйте позже' }
  })
  const error: unknown = await fetchAccounts({ accessToken: 'model-token' }, { inn: 'model-inn' }).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ZPAPIError)
  expect(error).toHaveProperty('message', expect.stringContaining('INTERNAL_ERROR'))
})

it('reports the complete observed 422 statement failure before transaction iteration', async () => {
  // Complete bank body, mail_inbound 173897, tinkoff-business build 140.
  const response = { errorMessage: 'Something went wrong. Please try again later.', errorCode: 'INTERNAL_ERROR', errorId: '5fcb7a5aa653c6a4' }
  fetchMock.get(/^https:\/\/business\.tinkoff\.ru\/openapi\/api\/v1\/bank-statement\?/, { status: 422, body: response })
  const error: unknown = await fetchTransactions({ accessToken: 'model-access-token' }, { inn: 'model-inn' }, { id: 'model-account' }, new Date('2026-10-07T00:00:00Z'), new Date('2026-10-22T00:00:00Z')).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ZPAPIError)
  expect(error).toHaveProperty('message', expect.stringMatching(/Unexpected bank statement response/))
  expect(error).toHaveProperty('message', expect.stringMatching(/422/))
  expect(error).toHaveProperty('message', expect.stringMatching(/INTERNAL_ERROR/))
})

it('[model] propagates a statement transport failure unchanged', async () => {
  // Unknown failures must not turn into successful empty history.
  const failure = new Error('Model transport failure')
  fetchMock.get(/^https:\/\/business\.tinkoff\.ru\/openapi\/api\/v1\/bank-statement\?/, { throws: failure })
  await expect(fetchTransactions({ accessToken: 'model-token' }, { inn: '' }, { id: 'model-account' }, new Date('2026-10-07T00:00:00Z'), new Date('2026-10-22T00:00:00Z'))).rejects.toBe(failure)
})
