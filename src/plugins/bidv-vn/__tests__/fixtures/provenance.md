# Fixture provenance

**Source:** BIDV SmartBanking Web (`smartbanking.bidv.com.vn`, web client 3.15.12.75, `main-RQRH23OO.js`) in Chrome 156 on Windows, one retail customer, 2026-12-09. Bodies are the decrypted payloads, captured in the page as they passed through `JSON.stringify` / `JSON.parse`. Three sessions were captured:
- a first login confirmed in the BIDV app;
- a repeat login with the stored browser identity;
- a third login, used only to capture the Napas card detail.

| Test | Response/event | Scope |
| --- | --- | --- |
| `converters/accounts/checking.test.ts` | `transferinsrv/accounts` (mid 10), request `accType: ""`; `cardbanksrv/card/detail` (mid 311) of both debit cards | Complete responses |
| `converters/transactions/*.test.ts` | `transferinsrv/accounts/history` (mid 12), five pages from 07/12/2026 back to 30/10/2026, and the first plugin run through Bootloader on 2026-12-09 | Complete records |
| `api.test.ts` | Login and session messages: `login` (mid 1) with `loginType` 15 and 1; `result-cross-login` (mid 30) codes 88 and 00; `SESSION-98`; the history paging requests | Reduced to consumed fields |
| `fetchApi.test.ts` | Observed `logout-user` (mid 9) result and request field names | Request headers and body layout follow the web client interceptor; secret values are model sentinels |
| `index.test.ts` | Same account list and history | Reduced to the fields the entrypoint consumes |

The decrypted responses are kept outside the repository with the session tokens and RSA keys removed. They were used to check that logs mask the customer's name in every form it takes in the history.

## Sanitization for `master`

**Names:**

| Real data | Replacement |
| --- | --- |
| Customer name, written in both word orders and as a given name | `TRAN BINH` / `BINH TRAN` / `Binh` |
| Sender of the internal transfer | `LE THI HOA` |
| Person named in the MSB recipient | `LEVANNAM` |
| Owner named in the MoMo merchant | `PHAM QUOC VIET` |

**Account and card numbers** (lengths preserved):

| Real data | Replacement |
| --- | --- |
| Customer account | `1234567890` |
| Own Timo account | `9021000000001` |
| Own Vietcombank account | `101234567` |
| Spouse's BIDV account | `6201000001` |
| Other BIDV recipient | `8819000002` |
| MSB recipient account | `96886600000001` |
| MoMo merchant account | `PMC2602400000000001` |
| QR merchant account | `MBFTEC0000000000001` |
| Napas recipient account | `1073000001` |
| Viettel subscriber number | `27240000001` |
| Card mask in remarks | `517453******1234` |
| Card masks in card details | `51745300****1234` (Mastercard), `97041873****5678` (Napas) |
| Card ids: `cardNo`/`cardId`, `moreInfo`, `relatedCardID` | `10000001`–`10000003` (Mastercard), `20000001`–`20000003` (Napas) |
| Statement e-mail `addrStmt` | `binh.tran@example.com` |

These replacements were also applied inside `txnRemark`. In the Vietcombank incoming remark, the space padding was kept at the observed fixed width of 190 characters before the reference. The session tokens, `accessKey`, `sessionId`, PIN and captcha value were redacted at capture time and are not used.

## Interpretation confirmed by the customer on 2026-12-09

- Both debit cards are linked to the current account; the card details name it as the primary account.
- Transfers to `6201000001` go to the spouse's BIDV account. The customer counts them as expenses.
- A card purchase in a foreign currency is posted as two rows with one `refNo`: the purchase and the conversion fee. The customer chose to import their sum as one expense; the card history (mid 312) shows the same sum as `amountVnd`.
- Every first login is confirmed in the BIDV app (face ID). After that, logins with the same browser identity did not ask for confirmation.

## Evidence gaps

**Login and session:**
- Codes for a wrong password or a wrong captcha have not been observed. The web client shows them from `des` of an error response; the plugin reports them as unexpected errors with `des`.
- `loginType` values other than 1 and 15 have not been observed: first activation, password expired, OTP verification, switching to IB. Value 8 is handled like 15, following the web client.
- It is unknown how long the bank trusts a confirmed browser. A plugin run through Bootloader confirmed that the trust survives logout (mid 9): the next run, four minutes later, logged in with `loginType` 1.
- The HTTP status of non-`00` responses was not recorded; the web client decrypts both success and error bodies.

**Accounts and history:**
- Only one VND current account was observed. No deposits, loans, credit cards or foreign-currency accounts.
- Card details were observed only for the two debit card types (1 and 2). Other card types, cards linked to several accounts and cards of a foreign-currency account have not been observed.
- No unposted card holds have been observed in the account history.
- The history request was observed only with `fromDate: ""`. How far back it goes is unknown; 30/10/2026 was reached with `moreRecord: "Y"`.
- Incoming interbank remarks name the sender account and bank but not the sender, so incoming transfers from the customer's own accounts at other banks are imported as income.
