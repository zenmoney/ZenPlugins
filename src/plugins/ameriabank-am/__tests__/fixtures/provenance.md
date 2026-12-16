# Fixture provenance

The fixtures originate from authorized MyAmeria web/API captures and Android
Bootloader observations. Selected bank records retain their complete field
structures. Model-only placeholders verify implementation invariants and do not
represent additional observed bank behavior.

Personal identifiers and reusable secrets are anonymized, removed or replaced with
public-safe values. Fixture-specific transformations preserve the relationships,
formats, collisions, separators and significant whitespace needed by each test.
Raw captures and session artifacts remain outside the repository. This document
omits customer names, account/card identifiers, merchant identities, transaction
amounts, activity dates, exact timestamps and other personal activity details.

`capture.json` covers accounts, cards, savings, product details, exchange documents,
general transaction history and deposit ledger entries. Account, card, product,
contract and operation identifiers use consistent replacements. Monetary values
use fixed alternatives preserving signs, currencies and relevant balance,
transfer, interest, tax and fee relationships. Dates are shifted consistently across related records and test boundaries.
Merchant text and utility/payment references use format-preserving replacements.
Interest rates and response structures are retained.

`deposit-history.json` contains shared-history records for deposit opening and
capitalization, including related interest and tax. Movements were checked against
shared transaction history, transaction details and product data. Shared history
provides currency, direction and stable operation identity; the deposit ledger
supplies reconciliation context. Technical renewal entries do not create separate
financial movements. Interest and tax retain their distinct shared-history
operations. Android Bootloader verification covered the resulting movements and
repeat-import stability.

The `auth/` fixtures cover observed login, push confirmation, wrong-password and
refresh responses. Authentication credentials and reusable session artifacts are
excluded or replaced with public-safe placeholders.

`online.json` contains selected Online records and overlapping shared-history
records. Its envelope count reflects the selected subset. Merchant/counterparty
names, addresses, locations, dates, amounts and references use example values.
Dates were shifted together to preserve ordering and intervals; monetary
transformations preserve cross-source equality and signs. Reference lengths,
collisions, shared prefixes, descriptor separators and significant whitespace
remain intact.

Online authorizations are pending transactions (`hold: true`) under
[STATUS-001](../../../../../docs/plugins/scrape/quality/amounts-and-statuses.md#status-001-preserve-lifecycle-states);
settled Online records are identity evidence only and do not produce financial
movements. Completed purchases come from approved shared history. A settled
reservation alone is not a completed purchase. Observed same-code
operations at distinct timestamps remain separate unless lifecycle evidence
supports a match. The fixture contains no refund or cancellation linkage for those
records; matching only by amount, merchant or short reference is insufficient.

An approved card transfer overlaps an authorization at the exact operation
timestamp, account, direction, currency and amount. Card purchases use different
booked UUIDs and later dates; history descriptors contain authorization references,
sometimes truncated to a prefix. Matching requires compatible account, direction,
currency and original amount, merchant/reference prefixes, and unique candidates.
Comparison tolerates observed whitespace after punctuation without rewriting
merchant output. A seven-day booking window bounds this heuristic. Unmatched or
ambiguous authorizations remain pending while present in the current source.

Matched authorizations retain their emitted identity and initiation date through
booking. When history was imported first, its movement identity remains stable.
Period boundaries apply to the initiation date. Saved unmatched records are
identity evidence only and are never replayed as current transactions. Model tests
verify persistence using observed settled records; the original Online fixture
does not contain a before/after authorization capture.

`online-lifecycle.json` preserves complete observed `pre-purchase:e-pos` and
`purchasecompletion:e-pos` pairs. Each pair shares a reference, card/account,
direction, currency, amount and merchant text, with completion occurring later.
Both stages were `SETTLED` at capture time. Application records confirmed duplicate
imports of the stages; their earlier raw `AUTHORIZED` responses were unavailable.

Separate older booked records establish merchant-spelling differences and reference
format. They are not presented as booked counterparts of the captured lifecycle
pairs; those counterparts were unavailable. Account numbers, operation UUIDs and
short references use consistent public-safe replacements. Merchant/counterparty names, addresses, locations and monetary values use
consistent examples. All timestamps are shifted by the same offset; display dates
retain their original language and padding. These transformations preserve record
structure, chronology, intervals, amount equality and the punctuation/whitespace
differences needed by the tests.

The `preauthorization` and `settledPreauthorization` records capture an independent
operation before and after settlement. Display-date languages differ between the
captures. These records establish pending/settled handling beyond the paired
purchase examples.

Only unique pre-purchase/completion pairs with identical card/account, bank
reference, direction, currency and merchant text are linked within the booking
window. Amounts must match except for a `PARTIALLY` debit reservation with a
smaller positive `SETTLED` completion. The case in `online.test.ts` includes the
approved history record for that smaller amount. An unmatched partial reservation
remains a reportable error. Completion retains an already emitted movement identity and the
initiation date in optional `origin` metadata. When neither stage was emitted,
the pre-purchase identity is used. Unrelated same-code payments remain distinct. Saved
metadata never replays absent transactions, and the plugin does not delete
existing ordinary duplicates. Tests using settled pairs as previously imported
state are labeled `[model]`; they verify identity migration and persistence without
inventing earlier bank responses. Application-side hold cleanup and the captured
purchase pairs reaching booked history remain unverified.

`online-transfer.json` contains a complete receiving-card `account:credit`
authorization and its approved `transfer:between-own-accounts` history record.
The records share an exact operation timestamp, amount, currency and receiving
account. History confirms the full transfer but labels its direction `EXPENSE`;
Online describes the receiving side as `CREDIT`. The former direction comparison
therefore returned the full transfer plus a separate incoming authorization.

The fixture retains every selected record field; the Online envelope count
reflects the selected subset. Account numbers, operation UUIDs, authorization
references, account-holder names and merchant/address text use public-safe
replacements. Dates and timestamps are shifted consistently, and the transfer
amount is replaced equally across both sources and all monetary fields. Account mapping
is consistent with the source account and receiving card in `capture.json`, whose
complete graph is reused by the regression tests.

Opposite-direction reconciliation requires converted output confirming a complete
two-movement internal transfer under the same bank identity. Account, currency,
amount and exact timestamp checks still apply. Uniqueness is assessed per account
side. Booked transfer movement IDs remain authoritative; a prior one-sided
authorization must not rename both sides. Tests verify the full monetary result,
previous-import metadata cleanup, repeated/overlapping imports, and preservation
of the pending credit without confirmed converted transfer evidence. Debit-side
authorization and cross-currency overlaps remain evidence gaps for this incident.

`reference-free-purchases.json` preserves four complete settled Online purchases
and their complete approved history counterparts from a local Android Bootloader
capture of plugin 0.4 build 1. The fresh scrape emitted both sources separately.
The booked descriptions omit the authorization references: two share merchant
words before differing location/address text, another ends after its location,
and another repeats its merchant brand followed by outlet zero. All four pairs
agree on account, debit direction, original currency and amount, and fall within
the existing seven-day booking window.

Identifiers, processor names, merchant/place/address text, amounts and dates use
consistent public-safe replacements. All timestamps share one fixed offset;
display month/year fields follow the shifted dates. Selected objects retain every
source field and significant whitespace. The Online envelope count describes the
selected subset. No authentication state or raw capture is included.

The regression returns each booked purchase once and does not emit settled Online
records as additional expenses. Online supplements booked history only while the
bank explicitly reports AUTHORIZED, with hold: true. When Online becomes SETTLED
before history arrives, the payment waits for booked history; the bank-reported
available balance remains authoritative. This known timing gap avoids guessing
identity from merchants or equal amounts. No statement download is needed.
Model coverage verifies that metadata saved by older versions cannot replay the
settled expenses. Already stored ordinary duplicates are not deleted by the plugin.

The closed-card balance transfer case in `converters/transactions/history.test.ts`
retains one complete approved `charge:commission` history record from a local
Bootloader session. The bank reported `flowDirection: "EXPENSE"` for the closed
debit card account omitted from `/api/accounts-and-cards`, while `creditAccountNumber`
pointed to an active current account. Account numbers, UUID, beneficiary name, amount
and shifted timestamp use public-safe replacements consistent with `capture.json`.

The empty exchange document cases in `converters/transactions/innerTransfer.test.ts`
come from a local Bootloader session on 2026-11-29 (Android application 26.10, build
1113). They retain one complete approved `exchange` history record, the complete
`/api/transactions/{id}` `data.transaction` object returned for it with
`document: []`, and the complete settled `account:credit` entry from
`/api/events/settled/{cardId}` of the credited USD card. The web application's
`/api/history/{id}` detail and its exchange screen showed only the debited AMD
amount for the same operation. The card credit has the same account and the same
second as the exchange; two further exchanges from the same session paired the
same way at one rate. Account numbers, the card ID, UUIDs, the operation and card
posting references, the beneficiary name (masked in the history checkpoint) and the
gateway street/city text use consistent public-safe replacements. Both amounts use
a replacement pair at a replacement rate, and all timestamps share one fixed shift
with the display day fields following it; the exact-second match between the
exchange and the card posting is preserved. Every source field is retained. No
authentication state or raw capture is included.
