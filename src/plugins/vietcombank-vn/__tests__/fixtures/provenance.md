# Fixture provenance

Source: VCB Digibank Web (`vcbdigibank.vietcombank.com.vn`, `main.js` 3.5.20.3) in Chrome 156 on Windows, one retail customer, 2026-12-09. Bodies are the decrypted payloads that the web client logged to its own console.

| Test | Response/event | Scope |
| --- | --- | --- |
| `converters/accounts/current.test.ts` | `get-list-account-via-cif` (mid 8), request without `type` | Complete response. `cif` was masked at capture time and replaced with a public-safe value |
| `converters/transactions/*.test.ts` | `transaction-history` (mid 14), 26/10/2026–25/11/2026, single page (`nextIndex: "-1"`) | Complete records |
| `api.test.ts` | `login` (mid 6) codes 3005, 20231 and 00 (trusted browser, second Bootloader run); new-browser messages 3008, 3010, 3011 and 3009 | Reduced to consumed fields. The field names, including `browserToken`, `transaction.tranId` and `transaction.listMethods: ["1"]`, were confirmed in the Bootloader run of 2026-12-09 (ZenMoney Android 26.10) |
| `index.test.ts` | Same account list and history | Reduced to the fields the entrypoint consumes |

Sanitization for `master`: the customer's name was replaced by `NGUYEN VAN AN`, the account number by `1012345678`, the card mask by `452404...1234`, and the client IP by `203.0.113.10`. These replacements were also applied inside `Description`, `Remark`, `Reference` and `SeqNo`. The card `token` and `rrn` were redacted with the same length. The random suffix of the interbank transfer reference was replaced.

Interpretation confirmed by the customer on 2026-12-09:
- The first date in a `UHHT..` card remark is the purchase day: the OPENCODE purchase posted on 24/11/2026 was made on 22/11/2026. The remark gives no time, so the plugin uses midnight of that day.
- `<sender name> Transfer` before `#SP#` is the default note of the sending bank app, so the text names the sender.
- The purchase appears in the app's history on its `PostingDate` (24/11/2026). Before that, only the balance shown by the app decreased. So the available balance already includes unposted card holds, and the plugin uses `availableBalance` as `balance`.

Evidence gaps:
- No history page continuation (`nextIndex` other than `-1`) has been observed.
- The meaning of the second date in a card remark (23/11/2026 for the OPENCODE purchase, between the purchase day and `PostingDate`) is unknown. The maximum posting lag is also unknown: 1–2 days were observed, and the plugin requests 7 extra days.
- No source of unposted card holds has been found: they are not in the account history, and the debit card has no history of its own. Until posting, the balance includes a hold that has no operation. `holdBalance` in `get-account-detail` was `0` in the only capture, taken while no hold was pending.
- No holds, multi-currency, deposit (FD), loan (LN) or credit-card records have been observed.
- Codes for a wrong captcha or a wrong OTP have not been observed.
