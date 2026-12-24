# Merchant parsing quality

Applies to transaction counterparty data. Field meanings are in the [transaction contract](../transactions.md#merchant-and-comment); useful purposes follow [comments](comments.md). Tables illustrate decisions, not bank fixtures.

## MERCHANT-001 Preserve known field boundaries

[One transaction](../testing.md#bank-parsing-and-interpretation) can establish a field boundary when the bank's data shows how to identify it.

Parsers MUST recognize the bank's format and extract merchant names as variable data. Do not select parsing rules or supply names through branches, regular expressions, or lookup tables keyed by individual merchants or brands. Use the operation type, field structure, and stable markers in the bank's format to identify the name.

**Review check.** Would a different merchant name in the same format require a code change? If so, the rule is too specific. When available, verify the same parser with [observed records](../../../project/fixtures.md#observed-evidence) for different merchants.

- **The bank's fields or layout identify the name separately from the place.** The converter MUST return `Merchant` with the name in `title`. Extract city and country where known and use `null` for missing place fields.
- **The field order and separators are known, but the name/place boundary is ambiguous.** Keep the combined text in `NonParsedMerchant.fullTitle` and describe the layout under [MERCHANT-004](#merchant-004-describe-known-fulltitle-layouts) if the syntax supports it.
- **The boundary and layout are both unclear.** Keep the combined text in `fullTitle` and omit this variant from `merchantFormats.ts`.

Use `title` for observed name-only text in the same source field, format, and operation class, including names extracted from transaction descriptions. Use `fullTitle` only for actual unresolved boundaries and record what remains unclear. Missing place data, an unimplemented parser, or hypothetical counterexamples do not justify `fullTitle`.

Parsing MUST preserve reliable structure supplied by the bank or an earlier parser. Do not merge known fields back into `fullTitle`. Use a known name to help parse other descriptions. The converter MUST include all supported [enrichment](#merchant-003-retain-enrichment-and-counterparty-identity). Correcting a field whose meaning was previously misidentified requires source evidence and a regression test.

Inspect all available relevant source fields together: separate counterparty fields, structured and unstructured remittance, every remittance-array item, additional information, and merchant enrichment. Assemble the most complete and structured result supported by that evidence. When choosing a preferred field, the converter MUST retain complementary information that the result can represent. Separate merchant identity/place from useful purpose under the [comment rules](comments.md). Completeness does not mean copying technical text, duplicating information, or guessing missing structure.

| Source evidence | Expected result |
| --- | --- |
| Separate merchant name and place fields | Preserve both fields. Split the place into city and country only when the bank's fields or layout establish the boundary. |
| Observed examples establish that a field or extracted fragment contains only a name, such as `G. SHOP`, with no contrary evidence in that format/class | Use `title: "G. SHOP"` with null unknown place fields, including when the source is a transaction description |
| A real counterexample shows mixed name/place text in a previously name-only format | Refine parsing using the distinguishing evidence; use `fullTitle` for the affected ambiguous form when the boundary remains unresolved |
| The bank uses `NAME / CITY / COUNTRY`, as in `PYATEROCHKA / MOSCOW / RUS` | Split at the slashes and return `title: "PYATEROCHKA"`, `city: "MOSCOW"`, and `country: "RUS"` |
| The bank uses `COUNTRY / CITY / NAME`, as in `RUS / MOSCOW / PYATEROCHKA` | Use `title: "PYATEROCHKA"`, `city: "MOSCOW"`, and `country: "RUS"` |
| The same bank supplies `IRL / APPLE.COM / ITUNES` in the same layout | Use `title: "ITUNES"`, `city: "APPLE.COM"`, and `country: "IRL"`. The domain occupies the confirmed city field. |
| Confirmed `AMAZON*MARKETPLACE//SEATTLE/US` layout | Parse according to this format, preserving the merchant name |
| Consistent `MCDONALDS       MOSCOW     RU` layout with country evidence | Parse meaningful whitespace separators before normalization |
| The city always occupies exactly 13 positions, including padding, immediately before the final two-letter country code | Count back 13 positions from the code and split the fields in the converter. Return `Merchant` |
| In `MCDONALDS MOSCOW RU`, the word count, recognizable city, and country-like suffix are the only clues to where the name ends | Keep `fullTitle: "MCDONALDS MOSCOW RU"` |
| The bank supplies a space-separated name and city in `COFFEE HOUSE SAN FRANCISCO` and a separate country field `US`. The name boundary remains ambiguous | Keep `fullTitle: "COFFEE HOUSE SAN FRANCISCO"` and declare `m c`. Omit the separate country under [MERCHANT-003](#merchant-003-retain-enrichment-and-counterparty-identity) |
| `APPLE.COM/BILL IRL CORK` appears in free text with no confirmed field boundaries | Keep `fullTitle: "APPLE.COM/BILL IRL CORK"`. A country code match alone cannot establish the country or field boundaries, regardless of its position. |
| A slash or repeated space occurs inside a real name | The character alone is not proof of a separator |
| Name is known and the city field is identified, but its text cannot be parsed further | Keep the confirmed name and city text intact |
| Bank supplies `creditorName: "ROSSMANN 138"`; confirmed description format contains `ROSSMANN 138 WARSZAWA` | Preserve `title: "ROSSMANN 138"` and extract `city: "WARSZAWA"` at the known name boundary; a single space is not a reason to downgrade to `fullTitle` |
| `JMP S.A. BIEDRONKA JMP S.A. BIEDRONKA 5238` follows `<legal entity> <brand> <legal entity> <outlet>`; another field supplies `BIEDRONKA 5238` | Identify the repeated `JMP S.A.` blocks and extract the brand between them: `title: "BIEDRONKA"`; unknown city/country remain null |
| Only the outlet name `BIEDRONKA 5238` is available, with no supported brand boundary | Keep `title: "BIEDRONKA 5238"`; removing digits does not establish a brand |
| Bank or an earlier parser supplies separate title/city/country and MCC | Retain those fields when cleaning a service prefix or adding other details |
| A confirmed merchant/place boundary leaves punctuation inside the place, such as `GIJON/XIXON` | Keep that punctuation within the field; it is not another boundary by itself |

## MERCHANT-002 Normalize after structural parsing

Inspect the raw string for field boundaries before cleanup. In merchant fields and comments, the converter MUST remove text that the observed format identifies as purely technical, such as a POS/ECOM prefix, terminal ID, service suffix, filler or its delimiter. Apply each cleanup only where the field, format and operation class support it. Cleanup alone does not establish name/place boundaries.

- **`merchant.fullTitle`** MUST preserve the extracted merchant text verbatim except for confirmed technical text. Keep the original case, punctuation, separators and whitespace, including padding within fixed-width columns. Do not automatically trim the string or collapse spaces.
- **`merchant.title`, `merchant.city`, `merchant.country` and `comment`** MAY have their whitespace normalized after parsing and selecting the useful text.

Punctuation is not garbage merely because it appears at a boundary. Preserve meaningful initials, abbreviations, names, place punctuation, and user text. MUST NOT strip apparent location markers such as `Gorod`, `G`, `G.`, or `S` without evidence; they can belong to a name/place.

The converter SHOULD select `merchant.title` from the operation's relevant fields for the same counterparty in this order: **brand, trading name, legal entity name**. Use separately supplied names or extract them from the observed structure; do not infer a brand by trimming legal forms, outlet numbers, or other meaningful name parts. Among variants of the selected name, preserve supported brand spelling; otherwise prefer mixed case over all-uppercase or all-lowercase, ignoring punctuation when comparing readability. Select an available spelling rather than mechanically changing case.

| Source evidence (illustrative) | Expected result |
| --- | --- |
| Fields supply `ACME SERVICES S.A.` and `Acme Services, SA.` as equivalent names of the same counterparty, with no established brand spelling | Prefer `Acme Services, SA.` for its mixed case |
| The creditor is `ACME ENERGY, S.A.` and the same operation's confirmed invoice layout supplies `Acme Energy, Factura: 42` | Use `title: 'Acme Energy'` and `comment: 'Factura: 42'` |
| Source evidence identifies `IKEA`, `IBM`, or `eBay` as the brand spelling, alongside mechanically recased variants | Preserve the supported brand spelling |
| The only supported name is an all-uppercase legal name | Preserve the supplied spelling and legal form |
| `BLUE MEDIA SPÓŁKA AKCYJNA .`, with the final ` .` established as filler | Remove that filler; retain `BLUE MEDIA SPÓŁKA AKCYJNA` |
| A combined merchant/place string remains ambiguous but has a known technical suffix | Remove the suffix and its delimiter. Keep the rest verbatim in `fullTitle` |
| `CO-OP GROUP FOOD EDINBURGH       GB` remains in `fullTitle` | Preserve all seven spaces before `GB` |
| A parsed city, country, or useful comment ends with a known filler/separator in that field's format | Remove it from that field too; preserve the useful value |
| `G. SHOP`, `CANAL+ Polska S.A.`, `GIJON/XIXON`, or an invoice reference `2026/09` | Preserve the meaningful punctuation; none justifies a general punctuation blacklist |
| A value is blank or contains only confirmed technical text | Use null for emptied city/country/comment; merchant presence follows the [nonblank-name contract](../transactions.md#merchant-and-comment) |

Cleanup applies to converted output, not to rewriting raw source records or fixtures; preserve those under [fixture rules](../../../project/fixtures.md). It does not change the separate rules for [runtime log sanitization](../../../debugging/log-sanitization.md) or [verbatim bank error messages](../../errors.md#bank-messages-and-terminal-scope).

## MERCHANT-003 Retain enrichment and counterparty identity

For both [merchant types](../transactions.md#merchant-and-comment), preserve available MCC, coordinates and the bank category where applicable. Do not invent MCC or geolocation from a merchant-name guess.

For `Merchant`, populate `city` and `country` whenever the evidence supports them. For `NonParsedMerchant`, keep any city or country already present in the combined text. Never return separate `title`, `city` or `country` fields alongside `fullTitle`.

Use a separately supplied country to help identify field boundaries. If the name and city still cannot be separated and the country appears only in that separate field, omit it from the result. Do not add it to `fullTitle`.

For an outgoing external transfer, including external P2P, use the known recipient; for incoming money, the known sender. Check account membership before treating P2P as external. Internal transfers normally have no external merchant. A payment purpose belongs in `comment`, not in a fabricated merchant title. Preserve useful user text under the [comment rules](comments.md).

Verification: full transactions cover the table cases, enrichment, P2P direction, and successive parsers retaining known structure and useful comments where supported. Check cleanup in each affected text field, including blank/emptied names with otherwise known enrichment. Missing bank samples remain gaps under the evidence rule.

## MERCHANT-004 Describe known fullTitle layouts

When fixed columns identify the fields, the converter MUST split them under [MERCHANT-001](#merchant-001-preserve-known-field-boundaries). For example, a confirmed layout with 25 characters for the name, 13 for the city and 2 for the country code yields a structured `Merchant`.

Describe the exact `merchant.fullTitle` emitted by the converter. The plugin MUST declare each confirmed layout that the syntax can express in [`merchantFormats.ts`](../manifest.md#merchant-formats). City length limits require [additional evidence](#choosing-formats-and-their-order).

### Format syntax

Export a non-empty array of distinct strings named `merchantFormats` in order of priority. Omit the file if no formats apply.

```ts
export const merchantFormats = ['m c CC', 'm c']
```

Each format describes possible splits of the entire `fullTitle`. For example, `m c CC` allows both `SAN FRANCISCO` and `FRANCISCO` as city candidates in `COFFEE HOUSE SAN FRANCISCO US`.

| Token | Meaning | Example text in `fullTitle` |
| --- | --- | --- |
| `m` | Merchant name, which can span several words | `COFFEE HOUSE` |
| `c` | [`Merchant.city`](../transactions.md#merchant-and-comment) of unknown length, possibly spanning several words | `SAN FRANCISCO` or `EXAMPLE.COM` |
| `c{,n}` | `c` with a maximum of `n` characters and no explicit minimum | `BIELSKO-BIAL` fits `c{,12}` |
| `c{min,max}` | `c` with a length between `min` and `max` characters, inclusive | `NEW YORK` fits `c{3,13}` |
| `CC` | Two-letter country code (alpha-2) | `US` |
| `CCC` | Three-letter country code (alpha-3) | `USA` |

Tokens are case-sensitive. Each uppercase `C` represents one letter of a country code. A single `C` is invalid. Each format must contain exactly one name and one city field, with at most one country code.

Use ASCII digits for widths. The bounds must satisfy `3 <= n <= 30` in `c{,n}` and `3 <= min <= max <= 30` in `c{min,max}`.

A single ASCII space between tokens requires whitespace at that boundary in `fullTitle`. The separator is excluded from both fields. Adjacent tokens allow a split at any character boundary, including next to a space. For example, `mc CC` requires a separator only before the country code. `mcCC` allows spaces at either boundary.

### Choosing formats and their order

The format MUST allow the intended split between the complete merchant name, city and optional country code. The name can include words that look like a city or country code. Other possible splits are expected.

List more specific formats first. Prefer splits at word boundaries over splits inside a word. Check overlapping formats against other `fullTitle` values from the same bank. Do not add speculative alternatives.

Omitting the space between `m` and `c` in either order (`mc`, `cm`, `mc CC`) allows splits inside words and can make parsing more expensive. Before adding such a format, you MUST verify in several original transactions from the same bank with this layout that the name and city run together or that all whitespace between them is field padding.

Use `c` by default. You MUST verify any explicit width across several transactions from the same bank with the same layout. The shortest and longest values in a sample alone cannot establish either bound.

- **Variable width.** For `c{,n}`, you MUST confirm that the bank consistently truncates different [`city` values](../transactions.md#merchant-and-comment) at `n` characters. For example, compare a fragment with the complete value in another field of the same transaction. Truncated domains count as evidence just like truncated city names. Use a range `c{min,max}` only when the data also establishes a minimum.
- **Exact width.** For `c{n,n}`, the bank's layout MUST show that the city field always occupies `n` characters in this variant, including padding. Padding after values of different lengths can confirm the width even if no value is truncated.

If the bank omits the separator before a two-letter country code only when the city field fills all `n` positions, that variant MUST use the exact width `c{n,n}CC`. For a 13-character field, use `m c{13,13}CC` if a separator before the city is required, or `mc{13,13}CC` if the name and city can run together.

| Evidence for the final `fullTitle` | Expected decision |
| --- | --- |
| Name, city and two-letter country code separated by spaces | Declare `m c CC` |
| The bank also emits the same layout without a country code | Declare `m c CC` before `m c` |
| City, name and two-letter country code joined without spaces. Observed cities range from 3 to 13 characters and all are complete | Declare `cmCC` |
| The same layout with one confirmed case of truncation at 13 characters | Keep `cmCC`. One example cannot establish the cutoff |
| The same layout with different cities consistently cut off at 13 characters | Declare `c{,13}mCC` |
| `MERCADONA CALDAS DA RAI` and `PINGO DOCE CALDAS DA RA` both fill 23 characters. The same city is cut to 13 or 12 characters depending on the name length | Keep `m c`. The limit applies to the whole string |
| Name, city and three-letter country code separated by spaces, with truncation and both bounds confirmed for this layout | For bounds of 3 and 13, declare `m c{3,13} CCC` |
| The field order or separators are uncertain | Keep `fullTitle`, record the missing evidence and omit this variant |
| The name and city remain ambiguous and the string ends with a confirmed numeric country code | Keep `fullTitle` intact and omit this variant. `CC` and `CCC` only represent letters |

### How spaces affect city width

For each possible split of `fullTitle`, count padding inside the city field toward its length. A value that fills the declared width may be truncated. If a space separates the field from the next one, exclude it from the width and write it explicitly in the format.

| `fullTitle` | How the intended split counts spaces | Format |
| --- | --- | --- |
| `SHOP BIELSKO-BIAL PL` | The 12-character city field ends before the separator | `m c{,12} CC` |
| `SHOP BIELSKO-BIAL PL` | The trailing space counts as the 13th character of the city field. Shorter fields can also directly precede the code in this layout | `m c{,13}CC` |
| `SHOP SAN FRANCISCO US` | The city occupies all 13 positions and a separate space precedes the country code | `m c{,13} CC` |
| `SHOPSAN FRANCISCO US` | The name and city run together and the country code still has a separate delimiter | `mc{,13} CC` |

When changing formats or the strings they describe, verify each affected layout against observed transactions. Check that the format allows the intended split of the exact `fullTitle` emitted by the plugin, including significant spaces. Changes to converter behavior follow the [converter test requirements](../testing.md#required-coverage).
