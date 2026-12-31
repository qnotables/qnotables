import pdfPages from './epstein-pdf-pages.json' with { type: 'json' }

export const explorer = '/research/epstein'
export const assetPath = '/research/epstein'
export const dojLibrary = 'https://www.justice.gov/epstein'

export type RecordEntry = {
  slug: string
  id: string
  title: string
  summary: string
  agency: string
  collection: string
  type: string
  date: string
  source: string
  pdf?: keyof typeof pdfPages
  originalPdf?: string
  mentions?: { name: string; locator: string; page?: number }[]
}

export const records: RecordEntry[] = [
  {
    slug: 'doj-release-announcement', id: 'DOJ · 2026-01-30', title: 'DOJ release announcement',
    summary: 'The Department of Justice describes its January 2026 production, review process, and scope. The figures in the announcement are DOJ’s own reporting.',
    agency: 'Department of Justice', collection: 'DOJ releases', type: 'Press release', date: '2026-01-30',
    source: 'https://www.justice.gov/opa/pr/department-justice-publishes-35-million-responsive-pages-compliance-epstein-files',
  },
  {
    slug: 'doj-letter-to-congress', id: 'DOJ · Letter · 2026-01-30', title: 'DOJ letter to Congress',
    summary: 'A six-page official letter describing the Department’s document identification, review, redaction, and production procedures.',
    agency: 'Department of Justice', collection: 'DOJ releases', type: 'Agency letter', date: '2026-01-30',
    source: 'https://www.justice.gov/letter-to-congress.pdf',
  },
  {
    slug: 'public-law-119-38', id: 'Public Law 119–38', title: 'Epstein Files Transparency Act',
    summary: 'The enacted law establishing disclosure requirements, permitted withholdings, and reporting to Congress.',
    agency: 'U.S. Congress', collection: 'Legislative records', type: 'Public law', date: '2025-11-19',
    source: 'https://www.govinfo.gov/app/details/PLAW-119publ38', pdf: 'public-law-119-38',
    originalPdf: 'https://www.govinfo.gov/content/pkg/PLAW-119publ38/pdf/PLAW-119publ38.pdf',
    mentions: [{ name: 'Ghislaine Maxwell', locator: 'Section 2(a)(2)', page: 2 }, { name: 'Jeffrey Epstein', locator: 'Section 2(a)(1)', page: 2 }],
  },
  {
    slug: 'hr-4405-engrossed', id: 'H.R. 4405 (EH)', title: 'H.R. 4405 — House-passed text',
    summary: 'The engrossed House version of the bill, preserved separately from the enacted public law.',
    agency: 'U.S. Congress', collection: 'Legislative records', type: 'Bill', date: '2025-11-18',
    source: 'https://www.govinfo.gov/app/details/BILLS-119hr4405eh', pdf: 'hr-4405-engrossed',
    originalPdf: 'https://www.govinfo.gov/content/pkg/BILLS-119hr4405eh/pdf/BILLS-119hr4405eh.pdf',
    mentions: [{ name: 'Ghislaine Maxwell', locator: 'Section 2(a)(2)', page: 2 }, { name: 'Jeffrey Epstein', locator: 'Section 2(a)(1)', page: 2 }],
  },
  {
    slug: 'maxwell-v-united-states', id: 'No. 24-1073', title: 'Maxwell v. United States — Supreme Court docket',
    summary: 'The official docket lists the petition, filings, and the October 6, 2025 denial of certiorari. A denial is not a new decision on the merits.',
    agency: 'U.S. Supreme Court', collection: 'Court records', type: 'Docket', date: '2025-10-06',
    source: 'https://www.supremecourt.gov/docket/docketfiles/html/public/24-1073.html',
    mentions: [{ name: 'Ghislaine Maxwell', locator: 'Case caption on the docket' }],
  },
]

export const people = [...new Set(records.flatMap(record => record.mentions?.map(mention => mention.name) ?? []))].sort()
export const pagesFor = (record: RecordEntry) => record.pdf ? pdfPages[record.pdf] : []
export const documentHref = (record: RecordEntry, page?: number) => `${explorer}/document/${record.slug}${page ? `?page=${page}#reader` : ''}`
const fields = ['collection', 'agency', 'type'] as const
export const optionsFor = (key: typeof fields[number]) => [...new Set(records.map(record => record[key]))].sort()
export type Params = Record<string, string | string[] | undefined>
const single = (value: Params[string], max = 120) => typeof value === 'string' ? value.slice(0, max).trim() : ''
export const pageNumber = (value: Params[string]) => typeof value === 'string' && /^[1-9][0-9]{0,5}$/.test(value) ? Number(value) : 1
const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ').trim()
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(`${value}T`)
const dateParam = (value: Params[string]) => { const date = single(value, 11); return validDate(date) ? date : '' }

export function catalogQuery(params: Params) {
  const choice = (values: string[], value: Params[string]) => values.find(item => item === single(value)) ?? ''
  return {
    q: single(params.q), id: single(params.id), from: dateParam(params.from), to: dateParam(params.to),
    person: choice(people, params.person), collection: choice(optionsFor('collection'), params.collection),
    agency: choice(optionsFor('agency'), params.agency), type: choice(optionsFor('type'), params.type),
  }
}

export function searchCatalog(query: ReturnType<typeof catalogQuery>, requestedPage: number, size = 4) {
  const terms = [...query.q.matchAll(/"([^"]+)"|([^\s"]+)/g)].map(match => normalize(match[1] ?? match[2])).filter(Boolean)
  const matches = (value: string) => terms.length > 0 && terms.every(term => normalize(value).includes(term))
  const entries = records.flatMap(record => {
    if (fields.some(key => query[key] && query[key] !== record[key])) return []
    if (query.id && !normalize(record.id).includes(normalize(query.id))) return []
    if ((query.from && record.date < query.from) || (query.to && record.date > query.to)) return []
    const mentions = record.mentions?.filter(item => item.name === query.person) ?? []
    if (query.person && !mentions.length) return []
    const metadataMatch = matches([record.title, record.id, record.summary, record.agency, record.collection, record.type].join(' '))
    const matchPages = pagesFor(record).flatMap((page, index) => matches(page.text) ? [index + 1] : [])
    if (terms.length && !metadataMatch && !matchPages.length) return []
    return [{ record, metadataMatch, matchPages, mentions }]
  })
  const pageCount = Math.max(1, Math.ceil(entries.length / size))
  const page = Math.max(1, Math.min(pageCount, requestedPage))
  return { entries: entries.slice((page - 1) * size, page * size), count: entries.length, page, pageCount }
}

export function catalogHref(query: ReturnType<typeof catalogQuery>, page: number) {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value))
  if (page > 1) params.set('page', String(page))
  return `${explorer}${params.size ? `?${params}` : ''}#catalog`
}

export const displayDate = (date: string) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))
