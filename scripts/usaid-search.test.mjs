import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveLink, catalog, documentDetail, filters, resultLimit, search, sourceLink } from '../lib/usaid-research.ts'
import { redactContact } from './prepare-usaid-data.mjs'

const find = (query) => search(filters(query))

test('pinned corpus counts and upstream grade totals', () => {
  assert.deepEqual({ ...catalog().totals }, { documents: 459, pages: 3831, rows: 4491 })
  assert.deepEqual(catalog().status.map(row => row.total), [1280, 1438, 1606, 167])
})

test('both FTS indexes match published examples and expected totals', () => {
  assert.equal(find({ q: 'Facebook' }).total, 218)
  assert.equal(find({ q: 'Ukraine' }).total, 262)
  const tiktok = find({ scope: 'pages', q: 'TikTok' })
  assert.equal(tiktok.total, 27)
  assert.ok(tiktok.hits[0].passage.toLowerCase().includes('tiktok'))
  const other = find({ scope: 'pages', q: 'TikTok', page: '2' })
  assert.equal(new Set([...tiktok.hits, ...other.hits].map(hit => hit.doc_id)).size, 14)
})

test('filters combine precisely and pagination cannot raise the limit', () => {
  assert.equal(find({ country: 'Ukraine' }).total, 231)
  assert.equal(find({ country: 'Ukraine', activity: 'media_development' }).total, 67)
  assert.equal(find({ country: 'Kenya', grade: 'C_proposed' }).total, 21)
  const email = find({ type: 'Email' })
  assert.equal(email.total, 780)
  assert.ok(email.hits.every(hit => hit.type === 'Email'))
  const page2 = find({ country: 'Ukraine', page: '2' })
  assert.equal(page2.hits.length, resultLimit)
  assert.ok(page2.hits.every(hit => !find({ country: 'Ukraine' }).hits.some(first => hit.uid === first.uid)))
  assert.equal(find({ page: '1000' }).page, Math.ceil(4491 / resultLimit))
  const pages = find({ scope: 'pages', country: 'Ukraine', activity: 'media_development' })
  assert.ok(pages.total > 0 && pages.total < 3831)
})

test('malformed input is bounded and FTS operators are treated as literal words', () => {
  for (const query of [{ q: '*' }, { q: 'a'.repeat(121) }, { q: ['Ukraine', 'TikTok'] }, { country: 'invalid' }, { page: '0' }, { scope: ['rows'] }]) {
    assert.ok(filters(query).error)
    assert.deepEqual(find(query).hits, [])
  }
  assert.equal(find({ q: '"Facebook" OR "TikTok"' }).total, find({ q: 'Facebook OR TikTok' }).total)
  assert.doesNotThrow(() => find({ q: "' OR 1=1 --" }))
})

test('document details preserve the row, quotation and numbered source reference', () => {
  const detail = documentDetail('batch-2-002', { p: '1', row: 'x1_01-010' })
  assert.equal(detail.doc.title, 'Next Steps on the Information Resilience Council')
  assert.equal(detail.selected.page, 1)
  assert.equal(detail.cited.uid, 'x1_01-010')
  assert.ok(detail.cited.quote.length > 25)
  assert.match(sourceLink(detail.doc.source_url, detail.cited.page), /^https:\/\/www\.usaid\.gov\/files\/.+\.pdf#page=1$/)
  assert.match(archiveLink(detail.doc.archive_path), /\/originals\//)
  assert.equal(documentDetail('batch-2-001', { row: 'x1_01-010' }).cited, undefined)
  assert.equal(documentDetail('../batch-2-002', {}), null)
  assert.equal(sourceLink('javascript:alert(1)', 1), null)
  assert.equal(sourceLink('https://www.usaid.gov.untrusted.example/test.pdf', 1), null)
  assert.equal(archiveLink('originals/../file.pdf'), null)
})

test('contact details are redacted without rewriting prose and date strings', () => {
  assert.equal(redactContact('Email: a.name @ example.org; Tel: +1 (202) 555-0182.'), 'Email: [contact redacted]; Tel: [contact redacted].')
  assert.equal(redactContact('name [at] example [dot] org\nMailing address: 1 Oak Lane'), '[contact redacted]\nMailing address: [contact redacted]')
  assert.equal(redactContact('Published 2026-12-08.'), 'Published 2026-12-08.')
})
