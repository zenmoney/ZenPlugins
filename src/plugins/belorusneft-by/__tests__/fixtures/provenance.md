# Fixture provenance

## Source

The converter fixtures are complete records of one real account, captured on 2026-12-23 from the web version of the application, `https://malankaplus.belorusneft.by`, with the token of its session:

- `GET https://bc.beloil.by/belorusneftpay/payment/api/v5/PaymentCard`, `/PaymentCard/{id}/balance` and `/Order?pageSize=50&pageIndex=0` (18 orders, the whole history)
- `GET https://apigateway.malankabn.by/central-system/api/v1/device-session-histories/all`

Order, account, card, product and payment ids, order, receipt and card numbers, card tokens, names, email and phone are replaced consistently. Shared dictionary ids and every other value are unchanged. The entrypoint and workflow tests reduce these responses to the fields under test. The raw capture stays in the ignored `logs` directory.

## Established facts

| Fact | Evidence |
| --- | --- |
| The converted operations give the wallet balance | 154.85 moved from the old wallet + 5.15 of two top-ups − 138.99 of five charging orders = 21.01, the captured balance |
| A charging order holds `sumRequired` and is charged `sum` | `sum` equals `count × price` of the product and the `bill` of the charging session in all five orders |
| `Correction` keeps the amount in `sumRequired`, `sum` is zero | The only correction, `IsLegacyBalanceTransfer: true`, equals the last balance of the old Malanka wallet |
| Top-ups carry the bank card, not the wallet | `paymentCardId` and `paymentCardCodeMasked` of both `TopUp` orders; the `PaymentCardIdOr` filter by the wallet omits them |
| Charging orders and sessions share no identifier | `paymentId` is `null` in the five sessions; `bill`, `energy` and a start 2–5 seconds after the order agree |
| Session pages start from 1 and hold at least 10 records | HTTP 400 messages of the server |
| Login: `POST /code_verif/initialization`, then `/code_verif/validate` with a numeric code and the attempt token in `WWW-Authenticate`; response flags `isPhoneReg`, `isEmailReg`, `isExpired`, `isLimitExceeded`; the link request after a login, whose failure is ignored; HTTP 401 ends the session | Web client bundle, modules `usePhoneAuthorization`, `provisionSapUserSafely` and `createHttpClient` |
| Order statuses and types | `OrderStatus` and `ProcessType` of the web client; only `Completed`, `Canceled` and `Opened` have been captured |

## Known gaps

- Bootloader runs on 2026-12-23 confirmed a login with the right code and a later run with the saved token. Answers to a wrong or expired code, exhausted attempts and an unregistered phone follow the web client and have not been captured.
- The token has no expiry claim, and the web client has no refresh request. The owner of the captured account has used the phone application since 2026-11-13 without a new SMS.
- The answer to an expired or revoked token has not been captured. On 2026-12-23 `bc.beloil.by` answered a request without a token with 401 and an empty body, but a well-formed token with a foreign signature with 500 and an empty body; `apigateway.malankabn.by` answered the latter with 401. Only 401 starts a new login. If a real token is ever rejected with 500, the synchronization fails visibly and the connection has to be created again.
- No order has been captured for a station whose city is only in the street address, so no test covers this fallback here. The only such session of the endpoint, `АЗС №20, г. Гомель, ул. Хатаевича` on 2026-11-10, was paid from the old wallet; its complete case is in the tests of `malanka-by`.
- No charging in progress has been captured. `Payed` and `Completing` orders are imported as holds of `sumRequired`.
- Fuel and goods paid from the wallet, a top-up through Oplati or by a certificate, a refund and a correction other than a credit have not been captured. An unknown correction, order type or status stops the synchronization.
- The second page of the orders and of the sessions has not been captured yet.
