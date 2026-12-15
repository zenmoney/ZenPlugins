# Fixture provenance

**Source:** UP Online, the web client of Bank BelVEB (`up.by`, bundle `2fe157cbc449e7632531`; SSO application `sso.up.by`, bundle `0cb1343206debe45fd67`), one retail customer, 2026-12-13. The requests were made by a local script that repeats the web client's requests (headers, bodies and order taken from the bundles); raw responses are kept outside the repository. Several up.by sessions were opened: a first login with password, SMS code and a new device PIN, later logins with the device PIN, and one new session with the SSO session cookie.

| Test | Response/event | Scope |
| --- | --- | --- |
| `converters/accounts/*.test.ts` | `GET /api/account/accounts`, `GET /api/deposit/deposit` | Complete records |
| `converters/transactions/*.test.ts` | `POST /api/history/operations-history` with `account` = IBAN of each account and of the deposit, period 2025-12-14…2026-12-13 (the whole history since the accounts were opened on 2026-02-16) | Complete records |
| `converters/transactions/serviceEvent.test.ts` | Same request without the `account` filter, period of the last six months | Complete records |
| `api.test.ts` | `GET /api/access/v2/login`, SSO `auth/login/params`, `auth/login` (password, PIN, wrong PIN), `auth/sms-code`, `PUT pin`, the OAuth callback, history paging, 401 after the token expired, 519 `OPERATION_TERMINATED` | Reduced to the fields that decide the flow; codes, tokens, device identifier and OAuth state are model values |
| `fetchApi.test.ts` | Request headers of the axios interceptors; SSO login response; OAuth callback redirect; an account posting | Secret values are model sentinels |
| `index.test.ts` | Same products and history records | Reduced to the converted fields |

The sum of all history records of each account and of the deposit (`accAmount` when present, otherwise `transAmount`) equals its balance in the account list, so the per-account history of the period is complete.

## Sanitization for `master`

| Real data | Replacement |
| --- | --- |
| Customer name (account and deposit postings) | `ИВАНОВ ИВАН ИВАНОВИЧ` |
| Phone number used as the ERIP personal account | `375290000000` |
| Client code inside IBANs, account numbers and postings | `100AB1`, also `100A B1` in `ibanReadable` |
| Interest account of the deposit | `BY44BELB90450000000000226000` |
| Card masks `**** <last4>` and `9..<last4>` in postings | `1111`, `2222`, `3333`, `4444` |
| Card identifiers `extraRsTech` / `extraRsRelated` and `cardId` in history | `100000010`/`100000011`, `100000020`/`100000021`, `100000030`/`100000031` |
| Deposit contract (`dealCode`, `paymentFor`) | `VF021226-0001` |

The replacements were applied to whole records, including free text. Receipt ids (`idCheck`), operation and payment order numbers, amounts and dates are unchanged.

## Protocol notes

- **TLS.** `up.by` and `sso.up.by` send only their own certificate (`*.up.by`), without the intermediate `GlobalSign GCC R46 AlphaSSL CA 2025`. The plugin trusts that intermediate certificate explicitly.
- **Login.** `GET /api/access/v2/login` with a client-generated `Session-ID` header returns the token of the up.by session (`APP_SESSIONID` cookie bound to that `Session-ID`), or the SSO entry URL. The SSO application then calls `POST /sso/auth/login/params` with the OAuth request (and `userUuid` of a known device), `POST /sso/auth/login` with `{ valueType: 'PASSWORD', value, userName }`, `POST /sso/auth/sms-code` with `{ smsCode }` when `using2FA` is true, and `PUT /sso/pin` with the SHA-256 hex of a new PIN when the login has no `redirectUri`. The `redirectUri` is the up.by callback; it sets `APP_SESSIONID` and redirects to `/home?token=<JWT>`.
- **Device PIN.** With the device `userUuid`, `auth/login/params` answers `correctUser: true, usingPIN: true`, and `auth/login` with `{ valueType: 'PIN', value: <sha256> }` returns `redirectUri` with `using2FA: false`: no SMS code, also for a customer with two-factor authentication. A wrong PIN answers `400 { message: 'ПИН-ключ введен неверно\n Количество оставшихся попыток: 4', attemptCount: 4, valid: false }`.
- **Token.** The JWT lives 20 minutes. After it expires the API answers `401` with an empty body, and `/api/access/v2/login` issues a new token of the same session (observed 18 seconds after the expiry). A session last used 14 minutes earlier, whose token had expired 5 minutes earlier, was gone: `/api/access/v2/login` returned the SSO entry URL. Synchronizations hours apart therefore log in with the device PIN.
- **History.** `POST /api/history/operations-history` `{ filters: { dateFrom, dateTo, account }, pagination: [{ pageOffset, pageSize }] }`; dates are Minsk day boundaries as the web client formats them. A period of 366 days is rejected with `422 DATA_PROCESSING_EXCEPTION`; 365 days are accepted. Paging continues while `pageOffset + pageSize < totalObject`; `pageOffset` counts records. `519 OPERATION_TERMINATED` occurred twice at unrelated requests; after it every history request of that session failed the same way for at least 10 minutes, while the same request succeeded in a new session.
- **Record kinds.** Card records (`operType: 'C'`, MCC in `sicCode`, `accAmount`/`accCurr` when the operation currency differs, `accountDate` when posted); operations made in UP Online (`idCheck`, `ibankGroupId`: 2300 ERIP payment, 2410 deposit opening); account postings (no `idCheck`). Card operations older than about four months are no longer returned as card records but as account postings with the operation day and amount in the text; the bank does not return both forms of one operation. Service events (push notifications, card account changes) have no amount or a zero amount.

## Evidence gaps

- No card purchase in a shop, card refund, cash withdrawal, pending card operation (card record without `accountDate`), fee (`feeAmount`), or card operation in a foreign currency debited in another currency. Fees are logged and not imported separately.
- No term deposit, credit or precious metal account (`credits` and `preciousMetalAccounts` of `/api/products/products` were empty). Deposits are imported as savings accounts; credits and precious metal accounts are reported in the log and not imported.
- The meaning of `state: 'A'` of operations made in UP Online is unknown, so their `hold` is `null`.
- Responses to a wrong password and to a wrong SMS code have not been observed; they fail as unexpected errors with the bank message in the log.
- The exact lifetime of the up.by session and the lifetime of the device PIN registration are unknown; expired sessions were renewed with the PIN within the same day only.
- The record `1261130 BELB @@CI  0001113` (0.01 USD on 2026-12-01, empty `paymentInstrument`) is returned only without the `account` filter and belongs to none of the accounts.
