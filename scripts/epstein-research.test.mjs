import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { catalogHref, catalogQuery, documentHref, pageNumber, pagesFor, records, searchCatalog } from '../lib/epstein-research.ts'

const search = (params = {}) => searchCatalog(catalogQuery(params), pageNumber(params.page))

test('catalog pagination is bounded and retains active options', () => {
  assert.equal(search().count, 5)
  assert.equal(search().entries.length, 4)
  assert.equal(search({ page: '9999' }).entries.length, 1)
  assert.equal(pageNumber('-2'), 1)
  assert.equal(catalogHref(catalogQuery({ agency: 'U.S. Congress' }), 2), '/research/epstein?agency=U.S.+Congress&page=2#catalog')
})

test('phrase search distinguishes catalog summaries from source text', () => {
  const law = search({ id: '119-38', q: '"report to Congress"' }).entries[0]
  assert.equal(law.record.slug, 'public-law-119-38')
  assert.deepEqual(law.matchPages, [3])
  const docket = search({ q: 'certiorari', collection: 'Court records' }).entries[0]
  assert.equal(docket.metadataMatch, true)
  assert.deepEqual(docket.matchPages, [])
})

test('validated filters compose, and indexed mentions include a source locator', () => {
  const result = search({ agency: 'U.S. Congress', type: 'Public law', person: 'Ghislaine Maxwell', from: '2025-11-19', to: '2025-11-20' })
  assert.equal(result.count, 1)
  assert.deepEqual(result.entries[0].mentions, [{ name: 'Ghislaine Maxwell', locator: 'Section 2(a)(2)', page: 2 }])
  assert.match(documentHref(result.entries[0].record, 2), /\?page=2#reader$/)
  assert.equal(catalogQuery({ from: '2025-02-30', q: ['x', 'y'], person: 'Not indexed' }).from, '')
  assert.equal(catalogQuery({ q: 'x'.repeat(1000) }).q.length, 120)
  assert.equal(search({ q: 'qqnotarecordqq' }).count, 0)
})

test('public PDF assets are bounded and page references exist', () => {
  for (const record of records) {
    assert.equal(new URL(record.source).protocol, 'https:')
    if (!record.pdf) continue
    const readAsset = suffix => readFileSync(new URL(`../public/research/epstein/${record.pdf}${suffix}`, import.meta.url))
    const pdf = readAsset('.pdf')
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
    assert.ok(pdf.length < 250_000)
    assert.ok(readAsset('-thumb.png').length < 25_000)
    for (const [index] of pagesFor(record).entries()) assert.ok(readAsset(`-${index + 1}.png`).length < 500_000)
    for (const mention of record.mentions ?? []) assert.ok(pagesFor(record)[mention.page - 1].text.replace(/\s+/g, ' ').includes(mention.name))
  }
})
