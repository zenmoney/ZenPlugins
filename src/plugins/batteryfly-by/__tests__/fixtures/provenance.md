# Fixture provenance

## Source

The converter fixtures are complete records of one real account, captured on 2026-12-23 by a Bootloader session (`yarn host batteryfly-by`) from:

- `GET /api/payment/payment-methods`
- `GET /api/user/payment/combined/account-history/all` (7 records since 2025-01-01)
- `GET /api/transaction/by-user` (1 charging session)

Payment, session, wallet, card and vehicle ids, the card number and the vehicle model are replaced consistently; every other value is unchanged. The entrypoint test reduces these responses to the fields under test. The raw capture stays in the ignored `.local/bootloader` directory.

## Established facts

| Fact | Evidence |
| --- | --- |
| `balanceAmount` is signed, `amount` is not | `accountAfter - accountBefore` equals `balanceAmount` in all 7 records, and the five wallet records add up to the captured balance, 9.15 BYN |
| A history record links to its session through `transactionId`; `finalPrice` equals the charged amount and `finalPrice / finalAmount` equals `rate`; `duration` is in minutes | The captured charging and its session |
| Pages are complete when `totalElements` items arrived; the history accepts at most 93 days | Web client `main.b8e31c5d1f7b76549457.js` and its chunk `46` |
| Subtypes `MANUAL_TOPUP`, `TOPUP`, `PROMISED`, `REFUND_DOWNTIME`, `WITHDRAW`, `WITHDRAW_DOWNTIME`, `MANUAL_WITHDRAW`, `WITHDRAW_PROMISED`, `KW_COUPON_TOPUP`, `KW_BACK`, `BURN_WITHDRAWAL` | Web client, chunk `46` |
| Keycloak realm `batteryfly`, client `api-dev`, authorization code flow with PKCE | Web client `main`, chunk `1` |

Timestamps without a zone are read as UTC: the author's run on 2026-08-24 received such session times, and as local time they were three hours early. Every timestamp of the capture above ends with `Z`.

## Known gaps

- Only `TOPUP`, `WITHDRAW`, `KW_COUPON_TOPUP` and `BURN_WITHDRAWAL` have been captured. Downtime, promised, manual and refund operations follow the names of the web client.
- No business account, no unfinished charging and no history longer than one page has been captured. The log mask for the `owner` of a business account is therefore not covered by a test.
- PowerBank kilowatts (`kwAmount`, `KW_ACCOUNT_PAYMENT` records) are not imported until Zenmoney confirms a kWh instrument: an account in an unknown instrument fails the whole synchronization, as the native BNB account did in bscscan.
