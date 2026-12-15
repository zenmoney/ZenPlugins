# Fixture provenance

**Source:** the `/services/v2` API of the Neo Bank Asia internet bank (`app.neobank.by`, web client bundle `main.16de2f7d41f87b2941c0.js`, page last modified 2026-08-28), one retail customer, 2026-12-13. The requests repeated those of the web client (`applicID` 1, `clientKind` 5) and were sent from Node.js 24 with the customer's credentials in three runs, followed by one run of the plugin itself. The web client is the Alseda iBank platform also used by RRB and Zepter Bank; its bank settings for Neo Bank Asia (`bankId` 4, `BTA-Bank`) select `products/getCardAccountStatement` for card statements.

| Test | Response | Scope |
| --- | --- | --- |
| `converters/accounts/*.test.ts` | `products/getUserAccountsOverview` and `products/getAccountsBalances` | Complete records |
| `converters/transactions/*.test.ts` | `products/getCardAccountStatement` of both card accounts and `products/getCurrentAccountStatement`, from the opening of each account to 2026-12-13 | Complete records |
| `api.test.ts` | Login answers (success, `10004` for a login that is not registered), `10001` for an expired or unknown session token, an empty statement | Reduced to consumed fields |
| `fetchApi.test.ts` | Request bodies of login, overview, balances and statements, the same login answers, a card account statement operation and a card record | Reduced to the requested, masked and visible fields |
| `index.test.ts` | The same overview, balances and statements | Reduced to the fields the entrypoint consumes |

The raw responses are kept outside the repository. Session and refresh tokens were masked at capture time and are not used.

## Sanitization for `master`

| Real data | Replacement |
| --- | --- |
| Customer name in `clientName` | `ИВАНОВ ИВАН ИВАНОВИЧ` |
| Card owner | `IVAN IVANOU` |
| Account ids `internalAccountId` and statement `accountNumber` | `3021111111111` (USD card account), `4002222222222` (BYN card account), `200033333333` (current account) |
| `accountNumber`, `ibanNum`, `cardAccountNumber`, `contractId` | The same layouts with the digits of the account number, `10000001`–`10000003` for contracts |
| Card mask, `extraRs`, `retailCardId`, `eripCardDetails`, `cardHash` | `4*** **** **** 1234`, `100000000002`, `30000002`, `4002222222222/1234`, `FixtureCardHash2…` of the same length |
| Full card numbers `cardPAN` | `4374880000001234` (BYN card), `4374890000005678` (previous card of the USD account) |
| Login in error texts | `ivanov2026` |

Amounts, dates, operation names, terminal names, MCC, `merchantId`, `transactionAuthCode` and `rrn` are unchanged.

## Interpretation confirmed by the customer on 2026-12-13

- `Выдача части на другой счет` of the current account and `Пополнение наличными в ПВН` or `On-line пополнение в устройствах Банка` of a card account with the same amount in the same second (or one second later) are the customer's transfers from the current account to the card, not cash.
- `Оплата услуг Нео Банк Азия (физ. лица)` sends money to the customer's own card at another bank. The statement names only the bank's payment terminal `OPLATA USLUG - NEO` (MCC 4900), which also appears on incoming top-ups, so it is imported as an expense with the operation name.

## Protocol observations

- `session/login` with login and password returned a session token without any confirmation for a new `deviceUDID`. The profile reported `LOGIN_CONFIRMATION: 0` and `EXTRA_AUTH.apiOn: "0"`. The response also has a `refreshToken`, which the web client does not use.
- Session lifecycle, 2026-12-15: the session token is an opaque 36-character string. A second login returned another token and the first one kept working. After 17.3 idle minutes (`sessionTime` is 900000) the overview answered `10001` `Сессия не найдена`, the same as for a token the bank does not know. The plugin persists the session and logs in again only on `10001` while checking it.
- Errors come with HTTP 400 and `errorInfo`: `10004` with `Внимание! Пользователь <login> не зарегистрирован.` for an unknown login, `10001` `Сессия не найдена` for an expired or unknown token, `10003` `Сессионный ключ не задан` without a token. `session/logout` answered `100041` `Ошибка аутентификации` with and without a body, so the plugin does not log out.
- Card account records have no balance; `products/getAccountsBalances` returned `amount` and `available` for card and current accounts, including the card account without cards. The web client shows `amount` as the account balance.
- `products/getCardAccountStatement` requested by `internalAccountId` alone returned the same operations as with the card hash, and also works for an account without cards. It selects operations by `transactionDate` (posting): an operation of 2026-11-20 posted on 2026-11-23 was returned only for the posting day. `products/getCurrentAccountStatement` selects whole days: any instant of a day returned all operations of that day. Bounds in the future are accepted.
- Three years of history were returned by one request; the two halves of the interval returned 71 + 21 operations of the 92. An interval without operations is answered without the `operations` field.
- Card operations are dated by `operationDate` (authorization); cash withdrawals and ERIP top-ups carry only the day as 21:00 UTC, which is midnight in Belarus.
- `Пополнение счета в кассе` (15 USD on 2023-11-01) is an account operation (`actionGroup` 2, no card fields) at the cash desk, made when the customer had no other account; it is imported as a cash deposit. The card top-up `Пополнение наличными в ПВН` names cash too, but every observed one was a transfer from the current account, so it is not given a cash side.
- `products/getFullStatementFromProcessing` answered `30001` and `card/getBalance` answered HTTP 500.
- `app.neobank.by` sends the complete certificate chain: `*.neobank.by`, `GlobalSign GCC R46 OV TLS CA 2025` and `GlobalSign Root R46` cross-signed by `GlobalSign Root CA`, so the plugin adds no trusted certificates.

## Evidence gaps

- No purchases, refunds or other merchant operations have been observed: the customer's cards were used only for the operations above. Unknown card operations keep `operationPlace` as an unparsed merchant with the MCC and the operation name as the comment.
- No pending (blocked) operations have been observed. The web client marks `operationType` 6 as blocked in statements; it is imported as a hold. Card statements select posted operations, so operations may appear only after posting.
- Only zero balances were observed, so the difference between `amount` and `available` is unknown.
- No deposits, credits, additional or corporate cards. Deposits are converted from the fields of the shared platform's overview model (`balanceAmount`, `ibanNum`) as savings accounts and loaded with `products/getDepositAccountStatement`; this is unverified. Credits, additional and corporate cards are skipped with a warning.
- A login rejected for a wrong password or a locked user has not been observed; the web client lists both under `10004`. Logins that require a confirmation code have not been observed.
- `overviewResponse.status.totalStatus` was always 0; other values are treated as an incomplete overview.
- The largest observed statement had 115 operations; a limit on the number of returned operations has not been observed.
