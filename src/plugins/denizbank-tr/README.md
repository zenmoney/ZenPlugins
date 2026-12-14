# ZenMoney DenizBank (Türkiye) plugin

Synchronizes accounts and card activity of DenizBank retail customers through the Janus API of the web bank
(`acikdeniz.denizbank.com`).

## How it works

1. **Sign-in** (`api.ts`). A saved session is extended while it is valid. Otherwise the plugin opens the captcha in a
   WebView, sends the credentials and continues with the second factor the bank selects for the customer: a push
   notification to approve in the MobilDeniz app or a code sent by SMS. Any other second factor stops the
   synchronization with an error. Details: [Sign-in](#sign-in).
2. **Card records.** `cards` lists the debit cards; `cards/new-debitcard-transactions/{guid}` returns their records for
   the requested period. The plugin reads the amount, the currency, the date and the `description` of each record,
   and the `account` and the `maskedCardNumber` of each card. Details: [Accounts](#accounts).
3. **Activities.** `accounts` lists the accounts; `accounts/{id}/activities` returns their activities. The activities
   of each account are converted together so that a separately booked fee or withholding can be combined with its
   principal operation. Every other activity becomes its own transaction, and the records of one transfer on two
   accounts are joined into one transfer ([details](#transfers-between-the-accounts-of-the-synchronization)).
4. **Matching.** A card record is matched to an activity by the last four digits of the card in the activity
   `description` and a date within 3 seconds. A matched record supplies the merchant name and, when its currency
   differs from the account currency, its amount as `invoice`. The names of all records of the same card are read for
   a card purchase without a matched record.

## Sign-in

The API requests go to `https://acikdeniz.denizbank.com/Janus/api/`, and the texts the plugin shows to the customer are
Turkish. Each fact below names its source. **Observed** is a stored sync report of November and December 2026,
**web client** is the Janus web bank `20261124.5671` and **Android app** is MobilDeniz 3.11.0; the two clients were
read statically. No stored report shows a customer whose second factor is the SMS code, so the SMS facts come from the
official clients.

### Request sequence

1. **Saved session.** The saved session holds the client id, the session token, the session key, `createdDate` and
   `timeoutSeconds`. While `createdDate + timeoutSeconds` is in the future, the plugin sends
   `GET auth/session-extension` and keeps the session. When the bank answers the expired-session state, the plugin
   signs in again; any other failure ends the synchronization. Without a valid session a background synchronization
   stops with `UserInteractionError` before the first request.
2. **Application version.** The start page of the web bank holds `window.versionInfo` (`20261124.5671` at the time of
   writing). The plugin reads it in a hidden WebView: the bank's edge filter rejects that document for the application
   HTTP client and serves it to a browser. The credentials request sends `JanusIB-<version>-<token>` as
   `applicationVersion`, with the `token` of the previous step, as the web client does.
3. **Session key.** `POST auth/token` without a session token carries the browser information (`browserAgent`,
   `browserName`, `browserVersion`, `clientDate`, `clientGMT`, `clientTime`, `isMobileBrowser`, `recordTime`,
   `screenResolution`) and `code`, the client id. The answer holds the first session `token` and the `encryptionKey`.
4. **Captcha.** `GET auth/captcha-create` returns `id` and `captchaByteData`, the image shown in a WebView. The plugin
   sends the answer upper-cased, as the web client does. The web client also appends `#<hCaptcha token>` to
   `captchaData` when its feature flag 29092025 is on; the plugin sends the image captcha only.
5. **Credentials.** `PATCH auth/token` carries `identifier`, `secret` and `captchaId`, each encrypted with the session
   key, `captchaData`, `grantType: 'username'` and `applicationVersion`. The plugin reads `currentTime`,
   `sessionTimeout` and the encrypted `authenticatorType`. This answer has `isSuccess: false` and an empty
   `errorMessage` although the credentials are accepted (observed), so the plugin does not check `isSuccess` here.
6. **Second factor.** The decrypted `authenticatorType` selects the [push approval](#push-approval) or the
   [SMS code](#sms-code). The answer returns the session token in the `X-Token` header (observed for the push
   approval).

Every API request carries `X-Client-Id`, the client id, and from the captcha on `X-Token`, the session token. JSON
bodies use `Content-Type: application/json-patch+json`, as the web client sends them. An `X-Token` response header
that differs from the token sent is adopted for the following requests; the interceptor of the web client does the
same.

### Encryption

AES-CBC with PKCS#7 padding and the key also used as the IV, the construction of the `EncryptionService` of the web
client. The static key, a constant of `api.ts`, decrypts the `encryptionKey` of the first answer into the session key.
The session key encrypts `identifier`, `secret` and `captchaId` of the credentials request and the `code` of both
second factors, and decrypts `authenticatorType`.

### Second factor

The plugin supports two values and logs them as `Second-factor authentication type`. Any other value, or one it
cannot decrypt, stops the synchronization with an ordinary error before the first request of a second factor.

| `authenticatorType` | Web client | Android app | Plugin |
| --- | --- | --- | --- |
| `sms` | code by SMS | code by SMS | supported |
| `mobileNotification` | notification to approve in MobilDeniz | not declared | supported |
| `hardToken` | SMS flow with `validationType=hardToken` | SMS screen with `validationType=hardToken` | not supported |
| `QR` | message about pairing a device in MobilDeniz or logging in with a QR code | not declared | not supported |
| `mobileSignature` | mobile signature | declared | not supported |
| any other value | mobile signature | SMS flow | not supported |

The Android app also declares `softToken`, `smsWithSoftToken`, `hardTokenWithSoftToken` and
`mobilSignatureWithSoftToken`. The mobile signature of the web client requests `POST auth/otp?isMobilSignature=true`
and sends the `fingerPrint` of the answer as the encrypted `code`.

### Push approval

1. After an alert in Turkish the plugin sends `POST auth/otp?isMobileNotification=true` with an empty body. The answer
   holds `pushSentId`, `maskedPhoneNumber` and `expiresIn` in seconds.
2. Every 5 seconds it sends `PATCH auth/token?validationType=mobileNotification` with `code`, the encrypted
   `pushSentId`, until `expiresIn` seconds have passed.

| Answer to the poll | Meaning | Result in the plugin |
| --- | --- | --- |
| `isSuccess: true` | approved; the session token is in `X-Token` (observed) | sign-in complete |
| `isSuccess: false`, `errorMessage: 'MOBILE_NOTIFICATION_ERROR'` | not approved yet (observed) | next poll |
| `errorMessage: 'MOBILE_NOTIFICATION_CANCEL'` or `'MOBILE_SIGNATURE_CANCEL'` | rejected in the app (web client) | `TemporaryError`: restart and approve the notification |
| other answer without success | unknown state | ordinary error `Unexpected push verification state` |
| `400` with `ErrorType 1`, `ErrorCode 0`, `ResponseType 0` and `Message` | not approved within `expiresIn` (observed) | `BankMessageError` with the bank's `Message` |
| no approval before `expiresIn` has passed | — | `TemporaryError` |

The web client polls every `PUSH_CHECK_TIME` seconds, a server parameter whose default in its code is 5, and allows
up to `PUSH_SEND_COUNT` notifications for one sign-in, default 3. The plugin sends one and does not resend.

The log keeps the first poll, the last one and each poll whose answer changed; the network helper logs no other
poll. A poll whose request fails although it is not logged is recorded with its elapsed time
(`verifyPush request failed`) before the original error ends the synchronization.

### SMS code

1. The plugin sends `POST auth/otp` with an empty body. The answer holds `maskedPhoneNumber` and `expiresIn` in
   seconds; the plugin treats both as optional.
2. It asks for the code with `inputType: 'number'`, naming the masked phone when the bank sent one, and sends
   `PATCH auth/token?validationType=sms` with `code`, the encrypted code. The answer may have an empty body: the
   Android app declares an empty response for this call and the web client counts every answer as a success.

Rules of the official clients:

- The code has exactly six digits: the web client limits the field to six characters and enables its sign-in button
  at six; the Android app submits at six.
- The countdown runs for `expiresIn` seconds. At its end the web client disables the code field and offers a new
  SMS; it allows three SMS for one sign-in. When the third SMS is not used either, it shows a message that the access
  is suspended for two hours.
- `ErrorCode 1716` in the answer to the verification means a wrong code, in the web client and as `INVALID_SMS_OTP`
  of the Android app.
- `ErrorCode` 3291, 3292 or 3290 in the answer to `auth/otp` means a blocked SIM (web client).

Behaviour of the plugin:

- An empty entry ends with `InvalidOtpCodeError`.
- An entry of another length is asked for again; the third entry is sent as typed.
- An entry after the countdown is not sent and ends with `InvalidOtpCodeError`.
- `ErrorCode 1716` in the answer to the verification ends with `InvalidOtpCodeError`; in the answer to `auth/otp` it
  stays an ordinary error.
- The plugin neither requests a new SMS nor asks again after a wrong code: a new code needs a new synchronization.

The HTTP shape of the `1716` answer and the answer to a code sent after the countdown are not observed.

### Error answers

A failed answer carries `ErrorType`, `ErrorCode` and `ResponseType`; the observed ones also carry `Message` and
`Title`. The plugin classifies:

| Answer | Request | Result in the plugin | Source |
| --- | --- | --- | --- |
| `401`, `ErrorType 1`, `ResponseType 5` | any | session expired: a saved session that is being extended is signed in again; any other call ends with the ordinary error `Session expired` | web client |
| `400`, `ErrorType 1`, `ErrorCode 1912201260`, `ResponseType 11` | credentials | `InvalidLoginOrPasswordError` | observed once |
| `400`, `ErrorType 1`, `ErrorCode 0`, `ResponseType 0`, `Message` | push poll | `BankMessageError` with the bank's `Message` | observed |
| `ErrorCode 1716` | SMS verification | `InvalidOtpCodeError` | official clients |
| anything else | any | ordinary error `Non-successful response` with the sanitized body in the log | — |

The two observed answers with their messages are in `__tests__/api/auth.test.ts`.

Codes of the official clients that stay ordinary errors in the plugin:

- Credentials (web client): `ResponseType 11` clears the entered login and password and shows a new captcha, whatever
  the code is. A code in the server parameter `ErrorCodes` marks a blocked customer (3291 and 3292: blocked SIM), and
  so does `ErrorCode` 1912201270. `ErrorCode` 1912201232 is a session error, 1912201262 a request to sign in again
  and 14063010 a data-protection message. `1912201260` appears in neither client by number and the Android app has no
  response type 11.
- SMS verification (web client): `ErrorCode` 104, 3014, 333014 and 1912201270 mark a blocked customer.
- Session (web client): `401` with `ResponseType` 6 or 8 ends the session, with `ResponseType` 7 it ends with the
  bank's message. `400` with `ResponseType 6` and `ErrorCode` 3014 or 1912201298, or with `ResponseType 1` and
  `ErrorCode` 104, ends the session too. In the Android app the response types 5, 6, 7 and 8 end the session.

### Session

- `sessionTimeout` of the credentials answer is the session lifetime in seconds: 570 in two stored reports (build 69,
  22–23 Nov 2026) and at least 28 minutes in three stored reports whose window still held that long (builds 38–58). The
  manifest asks the customer to raise the session duration in the internet banking settings to 30 minutes.
- The web client stores `sessionTimeout` with the accepted credentials, starts the countdown when the customer area has
  opened and moves the end of the session to `sessionTimeout` seconds after every answer, except for market-information
  calls. `expiresInWarning` seconds before that end it asks whether the customer wants more time, sends
  `GET auth/session-extension` on "Evet" and starts its countdown again. When the countdown ends, the web client closes
  the session itself. The Android app has no such call and counts with its own timers.
- The plugin counts the lifetime from the completed sign-in and from each extension. While
  `createdDate + timeoutSeconds` is in the future it sends `GET auth/session-extension` once per synchronization;
  afterwards a synchronization in the foreground needs the captcha and the second factor again, and one in the
  background ends with `UserInteractionError`. Observed in four stored syncs of builds 38–58: inside the window the bank
  answered the extension with an empty body and an `X-Token` of the signed-in length, and rejected the request that
  followed when it carried the previous token. The plugin adopts the rotated token and persists it at once.
- The extension does not show that the session is signed in. Observed in five stored syncs of builds 45–60: the bank
  answered it with an empty body for a request with the token of a session before the sign-in (20 characters in every
  stored cold login) and rejected the data request that followed. The plugin saves a session only after the second
  factor.
- Whether the bank moves the end of the session forward on activity, as the model of the web client implies, is not
  observed. Counting from the last answer would add at most the duration of the synchronization itself (21–62 seconds in
  the stored successful runs) to the lifetime, so the plugin keeps the window from the sign-in. No official client
  extends a session after its lifetime, and the bank's answer to such a request is not observed.
- Observed once (build 68, 17 Nov 2026): the bank rejected an extension inside the window; the report masks the status
  and the response type. An answer other than the session-timeout state of the [error answers](#error-answers) ends
  the synchronization with an ordinary error.

## Accounts

`GET accounts` returns `accounts`, the account list, with `hasKmhAccount` beside it. The plugin reads these fields of
an account: `id`, `iban`, `number`, `name`, `currencyCode`, `balance` and `availableBalance`. `convertAccounts`
(`converters.ts`) converts each account; the cards of the same synchronization take part in the conversion.

| Result | Source and rule |
| --- | --- |
| `id` | `id` |
| `instrument` | `currencyCode` |
| `title` | `name` without the spaces at its ends; the bank sends names with a trailing space |
| `balance`, `available` | `balance`, `availableBalance` as supplied |
| `creditLimit` | `0`; the answer holds no credit limit |
| `type` | `ccard` when at least one card uses the account, otherwise `checking` |
| `syncIds` | the IBAN, then the `maskedCardNumber` of every card that uses the account, without repeats and in a fixed order |

A card uses the account whose `number` equals the `account` of the card. The web client finds the account of a debit
card and of a virtual debit card in the same way (`debitcardupdate.module`: the linked account is the one with
`e.number === card.account`; `debitvirtualcardlimitdescribetransaction.module`: `accountList.find(i => i.number ==
card.account)`). The `maskedCardNumber` is kept as the bank supplies it, for example `5295 45** **** 1234`. A card
whose `account` is not the `number` of a returned account does not change an account.

The accounts seen in the stored reports are demand deposit accounts (vadesiz hesap), which are current accounts, and
time deposit accounts. The three reports that hold the `accounts` answer (31 Jan and 17 Nov 2026, one customer) show
four accounts whose `type` has 7 characters, the length of `VDSZMVD` and `VDSZYTR`, and other customers named their
foreign-currency accounts demand deposit accounts (`Vadesiz USD Hesabım`, `My Demand Deposit RUB Account`). A stored
sync result of 5 Nov 2026 also returns the two time deposit accounts of a customer, named `flat`, each with the
record of its opening; the `accounts` answer of that report is cut off, so their `type` is not visible. The reports
mask the product fields, so the plugin does not read them. The official clients tell the products apart by the `type`
code and by `originalProductType`:

| Product | Fields | Meaning in the official clients |
| --- | --- | --- |
| Demand deposit account (vadesiz hesap) | `type` begins with `VDSZ` | demand accounts; the Android app names `VDSZMVD` the demand account and `VDSZYTR` the investment account |
| Time deposit account (vadeli and birikimli mevduat hesabı) | `type` begins with `VDL` (`VDLMEVD`, `VDLARDM`) or `BRK` (`BRKMEVD`) | deposit accounts |
| Investment account | `originalProductType` is `Yatirim` | investment accounts (web client) |
| Credit (ihtiyaç kredisi and other loans, the `KMH` overdraft account) | `type` begins with `IHT` (`IHTKRED`) or `KRD` (`KRDLMEV`); `projectCode` `ROTATIF` or `SPOT`; `originalProductCode` `ISKONTO` | credit accounts |
| Other (`POSHBRC`, `MUHALCK`, `BRCGHSB`) | `type` begins with `POS`, `MUHAL` or `BRC` | separate groups |

## Card operations in the activity `description`

The merchant is read from the activity `description` by `convertMerchant` (`converters.ts`). Card digits below are
replaced.

| Operation | Description layout | Merchant |
| --- | --- | --- |
| Purchase in the country | `Harcama - <name> <city> <country>  (<channel> - ****1234)`, channel `POS` or `INTERNET` | name, city, country |
| Purchase in a foreign currency | `YD SANAL POS SATIŞ Kur:<rate> <masked card number> <amount> <currency>-<name> <city> <country>` | name of the matched card record, city, country |
| Card refund | `<masked card number>-<reference>-<name>-<city>-<country>` | name, city, country |

Every activity with the refund layout had a positive amount.

These layouts contain no independent payment purpose. Their converted transactions therefore have `comment: null`;
the merchant fields retain the human-readable name and place without the operation prefix, exchange rate, card mask,
channel, or reference. Descriptions outside these layouts remain available as comments.

The `description` of a card record is the merchant name: the web client shows it as the recipient of the card
transaction, and the Android app as its title when the bank supplies no `formattedTitle`. The bank cuts it at 24
characters.

### Name and city of a purchase in the country

- The name is cut at 25 characters. A shorter name is followed by one space and the city.
- The city follows a cut name without a space: in `Harcama - KAHVE DUNYASI-ANT.KNYALTIAntalya TR  (POS - ****1234)`
  the name is `KAHVE DUNYASI-ANT.KNYALTI` and the city is `Antalya`.
- The description holds one character more of a cut name than the card record. The card record
  `CAKIR KARDESLER UNLU MAM` belongs to `Harcama - CAKIR KARDESLER UNLU MAMUICEL TR  (POS - ****1234)` with the city
  `ICEL`.
- The city keeps the spelling of the bank (`Mersin`, `MERSIN`, `Istanbul`). The country is two capital letters.

The plugin separates the name from the city when:

- a card record is matched: its name marks the end of the merchant name, also for a cut name. The city is what
  follows that name, whatever the length of the text;
- no card record is matched and the layout fixes the boundary: the name is 24 characters long, the name and the city
  together are not longer than 25 characters, or the text contains no space. In a short text the last space ends the
  name, which holds for the one-word cities seen in this layout (`Antalya`, `MERSIN`, `Istanbul`); a city of several
  words, or a name without a city, is read correctly only with a card record, and no stored report shows either;
- no card record is matched and the text begins with the name of another record of the same card, followed by a space
  and the city or, for a name cut at 24 characters, by one more character and the city: in a stored sync the record
  `MIGROS-MENDERES MJET` separated the name of `Harcama - MIGROS-MENDERES MJET MERSIN TR  (POS - ****1234)`.
  When more than one name fits, the longest one is the merchant.

Every other description is returned as `NonParsedMerchant` with the name, the city and the country in `fullTitle`,
because the last space of a longer text may lie inside a cut name. In both of these the name stands before the city:

- `Harcama - MIGROS-MENDERES MJET MERSIN TR  (POS - ****1234)` without a record of its card: name `MIGROS-MENDERES MJET`
- `Harcama - KOCTAS-MERSIN MEZITLI FIXMERSIN TR  (POS - ****1234)`: name `KOCTAS-MERSIN MEZITLI FIX`

### Activities before the requested period

The bank also returns the activities of the day before `fromDate`, but the card records start at `fromDate` (observed
in four stored syncs: none of the 6 purchases dated before `fromDate` had a card record, and each of the 112 purchases
of the period had one). A purchase of that day has no `invoice`; its merchant is read from the description with the
names of the card records of the period, and it stays unparsed when no record of the period names its merchant.

### Place of a purchase in a foreign currency

- The name is cut at 22 characters and is always followed by a space. The description alone does not mark where the
  name ends: both the name and the city can contain spaces (`Max Value Software, LL Rockwall US`).
- The country can follow the city without a space: `OPENAI *CHATGPT SUBSCR SAN FRANCISCOUS` is San Francisco in the
  US.
- With a matched card record the merchant is the name of the record, the city and the country. Without one the whole
  text is returned as `fullTitle`; the names of the other records of the card are not read for this layout.

## Cash withdrawals in the activity `description`

An activity whose `description` begins with `ATM Para Çekme - ` or `ATM PARA ÇEKME - ` is a cash withdrawal
(`convertCashWithdrawal`, `converters.ts`). The transaction moves the amount between the account and cash, and an
`ATM ORTAK NOKTA` activity booked at the same time and in the same currency becomes its `fee`. The withdrawals of
stored sync results of 5 Nov and 2–3 Nov 2026 follow two layouts; their numbers are replaced.

| Layout | Example | `merchant` | `comment` |
| --- | --- | --- | --- |
| Numbers only | `ATM PARA ÇEKME - 990000000000000 - 10000000-529545******1234 - 1000 - 10000000 - 351`; the bank also sends it without the card number: `ATM PARA ÇEKME - 990000000000000 -  - 1000 - 10000000 - 351` | `null` | `null`: the description holds a terminal, numbers and a masked card number only |
| The ATM and its city | `ATM Para Çekme - MEZITLI LIPARIS CARREFOURMERSIN TR 000000000000001` | the text before the country and the code together with the country as `fullTitle` | `null` |

The description of the second layout does not show where the city starts (observed once), so the ATM and the city stay
together. A description that begins like a cash withdrawal and follows neither layout keeps the description as its
`comment`.

## Bank transfers in the activity `description`

`convertTransfer` (`converters.ts`) converts an activity as a transfer when its `description` follows one of these
layouts. The examples are from stored sync results, with names, messages and numbers replaced.

| Operation | Description layout and example | `merchant` | `comment` |
| --- | --- | --- | --- |
| Bank transfer | `<text> Banka: <four digits> SN: <digits>`; `Alex Example Banka: 0157 SN: 100000000000000000`. The text is what the customer or the sender wrote | `null` | the text before `Banka:`, with repeated spaces collapsed and without the spaces at its ends |
| Incoming payment of a payment service | `SENDER <service> KOR<number> <recipient> Q-C-<number> Banka: <four digits> SN: <digits>` | the service after `SENDER` | `null`; the rest of the text holds numbers and the name of the recipient |
| Incoming payment of a payment service | `<service> <number>, Asıl Gönderici:<sender> Gönderen: <service>` | the sender after `Asıl Gönderici:` | `null`; the rest of the text holds the service and a number |
| Outgoing havale | `Havale <text>`; `Havale JORDAN TAYLOR thank you for the book` | `null` | the text after `Havale` |
| Incoming havale | `<text> havale bedeli`; `JORDAN TAYLOR for the coffee havale bedeli` | `null` | the text before `havale bedeli` |

The digits after `Banka:` and `SN:` are not interpreted. The sign of the amount gives the direction: a bank transfer
with a negative amount is outgoing and one with a positive amount is incoming.

The text of a bank transfer or a havale is mostly a name, sometimes a name with a message and sometimes only a
payment purpose (`Example Villalari Sitesi aidat for October 2026Banka: 0064 SN: 100000000000000001`). The description
does not show where a name ends, so the plugin keeps the whole text as the `comment` and leaves the `merchant` empty.
A name becomes the `merchant` only where the bank marks it with `SENDER` or `Asıl Gönderici:`.

The converted transaction has one movement, that of the account with the `sum` of the activity, and two grouping keys
([below](#transfers-between-the-accounts-of-the-synchronization)). The plugin constructs no movement for the other
side: the description does not show whether the other account belongs to the customer or to somebody else, so a record
whose other side is not in the result stays an income or an expense with its `merchant` and its `comment`.

A `Fast Para Transferi Masrafı` activity becomes the `fee` of an outgoing bank transfer of the same account when
exactly one such fee and one outgoing bank transfer have the same date and currency. Otherwise the fee stays an
expense of its own.

### Transfers between the accounts of the synchronization

A transfer and also the opening of a time deposit (`<number of the deposit> Vadeli Hesap Açılışı`, converted with one
movement and the description as its `comment`) carry two grouping keys. Before the result is returned,
`groupTransfers` (`converters.ts`) joins the records that share a key and removes the keys.

- The first key is used for a time deposit opening only. It holds the number of the deposit and the amount, because
  the record on the account and the record on the deposit carry the same number:
  `1000-10000000-100 Vadeli Hesap Açılışı` with −150000 and with +150000.
- The second key holds the time, the currency and the amount. The bank books the two records of a time deposit
  opening in the same second (observed). Whether it books the two records of a transfer between the accounts of a
  customer in the same second is not observed.

When another account of the synchronization carries a record with the same key, the two records become one transfer
between the two accounts, with a movement for each account. A record whose other side is not in the result stays as
converted. A joined time deposit opening has no `comment`: both records carry the number of the deposit and the same
text, which the transfer does not need.

The second key also joins transfers that are not related: an outgoing and an incoming transfer of the same currency
and amount that are booked in the same second on two accounts of the result become one transfer between these
accounts, with the `comment` of the outgoing record, and the expense and the income disappear from the result. No
stored report shows such a pair. The key stays because the descriptions carry no reference that the two records of a
transfer share.

- The other record of a transfer is found only through these keys. Records booked in different seconds, in different
  currencies or with different amounts stay separate.
- Other transfer descriptions do not follow these layouts and stay an income or an expense with the description as
  their `comment`: a time deposit that matures or is closed (`Temdit Edilmedi. <number>`,
  `Vadeli Hesap Kapama. <number>`), an overnight deposit (`Kaptan Hesap - KAPTAN (Yatırım) Gecelik Vadeli Hesap
  Açılışı`, `Kaptan-Gecelik Vadeli Hesaptan Aktarım`) and, seen in stored transactions, transfers between the
  accounts of a customer (`<number> - <number> Hesaba Para Transferi`, `<number> - <number> Hesaptan Para
  Transferi`) and a currency exchange (`<amount> <currency> <rate> Kur Döviz Alış <number> hesaba`).

## Known limits

- Second factors other than the SMS code and the MobilDeniz notification are not supported: `hardToken`, `QR`, the
  mobile signature and an unknown value stop with an ordinary error before any second-factor request.
- The plugin neither resends the notification or the SMS nor asks again after a wrong SMS code.
- A saved session is used only within one lifetime from its sign-in or extension, and the lifetime is the session
  duration the customer set in the internet banking (570 seconds unless it was changed). Synchronizations that lie
  further apart sign in again.
- A closed captcha window and a captcha entry that takes more than 5 minutes end with ordinary errors.
- Wrong credentials are known from one stored report. The web client does not separate a wrong captcha value from
  wrong credentials, so a mistyped captcha may send the customer to the preferences instead of a new captcha.
- In `ATM Para Çekme - <ATM><city> <country> <code>` the ATM and its city are not separated
  ([cash withdrawals](#cash-withdrawals-in-the-activity-description)).
- The original amount and currency in the description of a foreign-currency purchase are used only through a matched
  card record.
- The card records are requested from `fromDate`, although the activities start one day earlier. A purchase of that
  day has no `invoice`, and its merchant stays unparsed when no record of the period names it.
- `hold` is always `false`.
- The product of an account is not read. A time deposit, investment or credit account is converted as a regular
  account with its balance, without deposit or loan terms.
- The credit limit is not read: the `accounts` answer holds no limit amount and `isKmhAccount`, the overdraft account
  (`KMH`), is not evaluated. Every account has `creditLimit: 0`.
- A closed account (`isClosed`) is not marked `archived`.
- A bank transfer or a havale is a transfer between two accounts of the result only when its other record is in the
  result and shares the same second, the currency and the amount; until then it is an income or an expense, also when
  the other account is skipped or its record lies outside the interval. Two unrelated transfers of the same amount in
  the same second are joined as well. Transfers in other layouts stay an income or an expense.
