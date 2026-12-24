# Fixture provenance

## Source

The converter fixtures are complete records of one real account, captured on 2026-12-23 by a Bootloader session (`yarn host malanka-by`, plugin at `421873a8`) from:

- `GET /payment/balance/`
- `GET /payment/transactions/types` and `GET /payment/history/pay-variants` (complete dictionaries)
- `POST /payment/history/users/current/requests`
- `GET /central-system/api/v1/device-session-histories/all`

Payment, session, user and wallet ids and receipt numbers are replaced consistently; every other value is unchanged. The entrypoint and paging tests reduce these responses to the fields under test. The raw capture stays in the ignored `.local/bootloader` directory.

## Established facts

| Fact | Evidence |
| --- | --- |
| `debit: true` credits the wallet, `debit: false` charges it | All 23 top-ups, 5 certificates and the cancelled fine have `true`; all 116 session payments, the fine and the reservation have `false`. With these signs the running balance of the 147 payments never drops below zero |
| Amounts are in kopecks | Session `bill` equals the payment `amount` in all 95 matched pairs; `(bill + discount) / energy` gives station tariffs such as 0.73 BYN |
| The payment history reports `totalElements: 131` on page 0 and 147 on page 1, and returned 147 unique payments | Captured pages |
| Charging sessions without paging parameters are cut to the latest 100 | 100 sessions returned for 116 session payments; `page` and `size` are parameters of `getUserDeviceSessionHistory` in the web client, `main.4bb18a80.js`. On 2026-12-23 the server answered HTTP 400 to `page=0&size=3`: `page: must be greater than or equal to 1`, `size: must be greater than or equal to 10`; a run from page 1 returned 100 and 21 sessions |
| Login errors: `errors[].code` `INVALID_PASSWORD` / `NOT_FOUND`, or `message` `Invalid username or password` / `User not found`; an expired token returns 401 `Unauthorized` | Web client request wrapper and toasts, `main.4bb18a80.js`. On 2026-12-23 the server answered an invalid token with 401 and an empty body |

## Known gaps

- **Migrated wallets.** Belorusneft moved the wallet of the captured account to the new "АЗС + Malanka" application (`by.belorusneft.malankaplus`). Since 2026-11-13 this API reports a zero balance and no payments for it, and later sessions have `paymentId: null`: they are paid from the new Belorusneft wallet, which is a different account with its own API and login. This plugin covers the old wallet only.
- Only a zero balance has been captured, so the kopeck scale of `/payment/balance/` relies on the payment amounts.
- No session paid directly by card, no `BALANCE_ADJUSTMENT` and no Oplati or corporate transfer has been observed; their handling follows the dictionaries.
- A full payment page marked `last: true` has not been captured. The plugin requests the next page then, because the server undercounts the total; no test covers it. A payment page without `last` has not been observed either.
- `adjustmentAmount` was `null` in every record, including those with `adjustmentTime`; the plugin ignores both fields.
