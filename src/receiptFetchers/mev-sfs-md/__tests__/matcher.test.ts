import { manifest } from '../ZenmoneyManifest'

// MEV response convertReceipt-02.html links to the verifier. Report 260838
// (MEV build 7) contains a SIFT QR that matched MEV as a substring.
test('accepts MEV verification links without claiming SIFT receipts', () => {
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  assert(matcher instanceof RegExp)
  expect(matcher.test('https://mev.sfs.md/receipt-verifier/11AEA1E3315E10DA18D6A0665BC63777')).toBe(true)
  expect(matcher.test('https://sift-mev.sfs.md/receipt/06A61F3B3401025AC39F372EE804661F')).toBe(false)
})
