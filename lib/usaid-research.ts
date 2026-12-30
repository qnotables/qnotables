import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

export const explorer = '/research/usaid'
export const resultLimit = 16
export const grades = { A_funded: 'Funded', B_done: 'Done', C_proposed: 'Proposed', D_discussed: 'Discussed' } as const
export type Grade = keyof typeof grades
export type Params = Record<string, string | string[] | undefined>
type Metadata = { doc_id: string; title: string; type: string; source_url: string }
export type RowHit = Metadata & { kind: 'row'; uid: string; page: number; grade: Grade; activity: string; country: string; what: string; quote: string; quote2: string | null; quote2_page: number | null }
export type PageHit = Metadata & { kind: 'page'; entry: number; page: number; passage: string; source: string }
type Filters = ReturnType<typeof filters>

let database: DatabaseSync | undefined
function db() {
  if (database) return database
  // Use Node's loader so bundlers do not wrap the native SQLite module in require().
  const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite') | undefined
  if (!sqlite) throw new Error('USAID search requires a Node.js runtime with SQLite and FTS5.')
  return database = new sqlite.DatabaseSync(join(process.cwd(), '.usaid-cache', 'data-v1.2.sqlite'), { readOnly: true })
}

const rowsSelect = `SELECT 'row' AS kind, r.uid, r.doc_id, r.page, r.grade, r.activity, r.country, r.what, r.quote,
  r.quote2, r.quote2_page, d.title_on_usaid_gov AS title, d.type_on_usaid_gov AS type, d.address_on_usaid_gov AS source_url`

let options: { countries: string[]; types: string[]; activities: string[]; totals: { documents: number; pages: number; rows: number }; status: { grade: Grade; total: number }[] } | undefined
export function catalog() {
  if (options) return options
  const list = (sql: string) => (db().prepare(sql).all() as { value: string }[]).map(({ value }) => value)
  return options = {
    countries: list('SELECT DISTINCT country AS value FROM row_countries ORDER BY country COLLATE NOCASE'),
    types: list("SELECT DISTINCT type_on_usaid_gov AS value FROM documents WHERE type_on_usaid_gov <> '' ORDER BY value COLLATE NOCASE"),
    activities: list('SELECT code AS value FROM activity_codes ORDER BY code'),
    totals: db().prepare('SELECT (SELECT count(*) FROM documents) documents, (SELECT count(*) FROM pages) pages, (SELECT count(*) FROM rows) rows').get() as NonNullable<typeof options>['totals'],
    status: db().prepare('SELECT grade, count(*) AS total FROM rows GROUP BY grade ORDER BY grade').all() as NonNullable<typeof options>['status'],
  }
}

export function readPage(value: Params[string], max = 1000) {
  return typeof value === 'string' && /^[1-9][0-9]{0,3}$/.test(value) && Number(value) <= max ? Number(value) : 1
}

export function filters(params: Params) {
  const { countries, types, activities } = catalog()
  let error = ''
  function option(key: string, choices: readonly string[], label: string) {
    const value = params[key]
    if (!value) return ''
    if (typeof value === 'string' && choices.includes(value)) return value
    error ||= `Choose a valid ${label}.`
    return ''
  }
  const raw = typeof params.q === 'string' ? params.q : ''
  const q = raw.length <= 120 ? raw.trim() : ''
  const terms = (q.match(/[\p{L}\p{N}]+/gu) ?? [])
  if (Array.isArray(params.q) || raw.length > 120 || terms.length > 12 || (q && !terms.length)) {
    error = 'Use up to 12 words and 120 characters, including at least one letter or number.'
  }
  const match = terms.map(term => `"${term}"`).join(' AND ')
  const scope = option('scope', ['rows', 'pages'], 'search scope') === 'pages' ? 'pages' : 'rows'
  const type = option('type', types, 'document type')
  const country = option('country', countries, 'country or region')
  const activity = option('activity', activities, 'activity')
  const grade = option('grade', Object.keys(grades), 'record status')
  if (params.page && readPage(params.page) === 1 && params.page !== '1') error ||= 'Choose a valid results page.'
  return { q, match, scope, type, country, activity, grade, page: readPage(params.page), error }
}

export function search(input: Filters) {
  if (input.error) return { hits: [], total: 0, page: 1 }
  const { match, scope, type, country, activity, grade } = input
  const pageScope = scope === 'pages'
  const clauses: string[] = []
  const values: string[] = []
  const rowClauses: string[] = []
  const rowValues: string[] = []
  if (match) { clauses.push(`${pageScope ? 'pages_fts' : 'rows_fts'} MATCH ?`); values.push(match) }
  if (type) { clauses.push('d.type_on_usaid_gov = ?'); values.push(type) }
  if (country) { rowClauses.push('r.uid IN (SELECT c.uid FROM row_countries c WHERE c.country = ?)'); rowValues.push(country) }
  if (activity) { rowClauses.push('r.activity = ?'); rowValues.push(activity) }
  if (grade) { rowClauses.push('r.grade = ?'); rowValues.push(grade) }
  if (rowClauses.length) {
    if (pageScope) {
      clauses.push(`(p.doc_id, p.page) IN (SELECT r.doc_id, CASE k.n WHEN 1 THEN r.page ELSE r.quote2_page END
        FROM rows r CROSS JOIN (SELECT 1 AS n UNION ALL SELECT 2) k WHERE ${rowClauses.join(' AND ')})`)
    } else clauses.push(...rowClauses)
    values.push(...rowValues)
  }
  const from = pageScope
    ? `${match ? 'pages_fts JOIN pages p ON p.rowid = pages_fts.rowid' : 'pages p'} JOIN documents d ON d.id = p.doc_id`
    : `${match ? 'rows_fts JOIN rows r ON r.rowid = rows_fts.rowid' : 'rows r'} JOIN documents d ON d.id = r.doc_id`
  const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : ''
  const total = (db().prepare(`SELECT count(*) AS total FROM ${from}${where}`).get(...values) as { total: number }).total
  const page = Math.min(input.page, Math.max(1, Math.ceil(total / resultLimit)))
  const pageSelect = `SELECT 'page' AS kind, p.rowid AS entry, p.doc_id, p.page, p.source, d.title_on_usaid_gov AS title, d.type_on_usaid_gov AS type,
    d.address_on_usaid_gov AS source_url, ${match ? "substr(snippet(pages_fts, 3, '', '', ' … ', 30), 1, 450)" : 'substr(p.text, 1, 350)'} AS passage`
  const order = `${match ? (pageScope ? 'pages_fts.rank, ' : 'rows_fts.rank, ') : ''}${pageScope ? 'p.doc_id, p.page, p.rowid' : 'r.doc_id, r.page, r.uid'}`
  const hits = db().prepare(`${pageScope ? pageSelect : rowsSelect} FROM ${from}${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...values, resultLimit, (page - 1) * resultLimit) as (RowHit | PageHit)[]
  return { hits, total, page }
}

export function documentDetail(id: string, params: Params) {
  if (!/^[a-z0-9-]{1,48}$/.test(id)) return null
  const doc = db().prepare(`SELECT id AS doc_id, title_on_usaid_gov AS title, type_on_usaid_gov AS type,
    address_on_usaid_gov AS source_url, what_the_document_is AS description, file_in_this_repository AS archive_path, pages, rows AS row_count FROM documents WHERE id = ?`).get(id) as
    (Metadata & { pages: number | null; row_count: number; description: string; archive_path: string | null }) | undefined
  if (!doc) return null
  const sourcePage = typeof params.p === 'string' && /^[1-9][0-9]{0,3}$/.test(params.p) ? Number(params.p) : null
  const selected = sourcePage === null ? undefined : db().prepare('SELECT page, group_concat(DISTINCT source) AS source FROM pages WHERE doc_id = ? AND page = ? GROUP BY page').get(id, sourcePage) as { page: number; source: string } | undefined
  const uid = typeof params.row === 'string' && /^[a-z0-9_-]{1,40}$/.test(params.row) ? params.row : ''
  const from = 'FROM rows r JOIN documents d ON d.id = r.doc_id WHERE r.doc_id = ?'
  const cited = uid ? db().prepare(`${rowsSelect} ${from} AND r.uid = ?`).get(id, uid) as RowHit | undefined : undefined
  const recordPage = Math.min(readPage(params.page), Math.max(1, Math.ceil(doc.row_count / resultLimit)))
  const hits = db().prepare(`${rowsSelect} ${from} ORDER BY r.page, r.uid LIMIT ? OFFSET ?`).all(id, resultLimit, (recordPage - 1) * resultLimit) as RowHit[]
  return { doc, selected, cited, hits, recordPage }
}

export function sourceLink(value: string, page?: number | null) {
  try {
    const url = new URL(value)
    if (url.origin !== 'https://www.usaid.gov' || url.username || url.password) return null
    if (page && /\.pdf$/i.test(url.pathname)) url.hash = `page=${page}`
    return url.href
  } catch {
    return null
  }
}

export function archiveLink(value: string | null) {
  if (!value?.startsWith('originals/')) return null
  const parts = value.split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[\\\u0000-\u001f]/.test(part))) return null
  return `https://github.com/kevinnbass/usaid-files-data/blob/4ff51c3ec4a80bb3b843967123325e883c994ea4/${parts.map(encodeURIComponent).join('/')}`
}

export function searchLink(input: Pick<Filters, 'scope' | 'q' | 'type' | 'country' | 'activity' | 'grade' | 'page'>) {
  const params = new URLSearchParams()
  for (const key of ['scope', 'q', 'type', 'country', 'activity', 'grade'] as const) {
    if (input[key] && !(key === 'scope' && input[key] === 'rows')) params.set(key, input[key])
  }
  if (input.page > 1) params.set('page', String(input.page))
  return `${explorer}${params.size ? `?${params}` : ''}`
}

export function activityLabel(value: string) {
  return value.replaceAll('_', ' ').replace(/^./, first => first.toUpperCase()).replace(/\busaid\b/gi, 'USAID')
}
