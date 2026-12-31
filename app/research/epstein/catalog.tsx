import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, FileText, Search } from 'lucide-react'
import { assetPath, catalogHref, catalogQuery, displayDate, documentHref, explorer, optionsFor, people, searchCatalog } from '@/lib/epstein-research'

const control = 'w-full min-w-0 rounded-sm border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary'
const pageLink = 'inline-flex min-h-10 items-center rounded-sm border border-border px-3 hover:border-primary hover:text-primary'

export function Catalog({ query, result }: { query: ReturnType<typeof catalogQuery>; result: ReturnType<typeof searchCatalog> }) {
  return (
    <section id="catalog" className="scroll-mt-24" aria-labelledby="catalog-heading">
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <form action={`${explorer}#catalog`} className="flex flex-col gap-4 self-start border border-border bg-card p-4" key={JSON.stringify(query)}>
          <h2 className="font-mono text-sm font-semibold uppercase tracking-wider">Search &amp; filters</h2>
          <label className="flex flex-col gap-1 text-sm">Keywords or phrase<input name="q" defaultValue={query.q} maxLength={120} placeholder={'e.g. "report to Congress"'} className={control} /></label>
          <label className="flex flex-col gap-1 text-sm">Document ID<input name="id" defaultValue={query.id} maxLength={120} placeholder="e.g. 119-38" className={control} /></label>
          {([{ key: 'collection', label: 'Collection' }, { key: 'agency', label: 'Source agency' }, { key: 'type', label: 'Document type' }, { key: 'person', label: 'Documented name' }] as const).map(({ key, label }) => (
            <label key={key} className="flex flex-col gap-1 text-sm">{label}
              <select className={control} name={key} defaultValue={query[key]}>
                <option value="">{key === 'person' ? 'Any indexed name' : 'All'}</option>
                {(key === 'person' ? people : optionsFor(key)).map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
          ))}
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="text-sm text-muted-foreground">Verified record date</legend>
            <label className="flex min-w-0 flex-col gap-1 text-sm">From<input className={control} type="date" name="from" defaultValue={query.from} /></label>
            <label className="flex min-w-0 flex-col gap-1 text-sm">To<input className={control} type="date" name="to" defaultValue={query.to} /></label>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <button className="inline-flex min-h-10 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90" type="submit"><Search aria-hidden="true" className="size-4" /> Search</button>
            {Object.values(query).some(Boolean) && <Link className="text-sm text-primary underline underline-offset-4" href={`${explorer}#catalog`}>Clear filters</Link>}
          </div>
        </form>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
            <h2 id="catalog-heading" className="font-heading text-2xl font-semibold uppercase">Document catalog</h2>
            <p className="font-mono text-sm text-muted-foreground">{result.count} {result.count === 1 ? 'record' : 'records'}</p>
          </div>
          {result.count === 0 && <p className="border border-border bg-card p-5 text-muted-foreground">No records match these filters. Try a different document ID, phrase, or date range.</p>}
          <ul className="flex flex-col gap-3">
            {result.entries.map(({ record, metadataMatch, matchPages, mentions }) => (
              <li key={record.slug} className="flex items-start gap-4 border border-border bg-card p-4 sm:gap-5">
                <div className="hidden w-16 shrink-0 sm:block">
                  {record.pdf ? <Image src={`${assetPath}/${record.pdf}-thumb.png`} width={64} height={83} alt="" sizes="64px" className="border border-border" /> : <div className="flex aspect-3/4 items-center justify-center border border-border bg-muted text-muted-foreground"><FileText aria-hidden="true" className="size-6" /></div>}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="break-words font-mono text-sm text-primary">{record.id} <span className="text-muted-foreground">/ {record.type}</span></p>
                  <h3 className="text-pretty text-lg font-semibold leading-snug"><Link className="hover:text-primary hover:underline" href={documentHref(record)}>{record.title}</Link></h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{record.summary}</p>
                  <p className="text-sm text-muted-foreground">{record.agency} · <time dateTime={record.date}>{displayDate(record.date)}</time></p>
                  {metadataMatch && <p className="text-sm text-muted-foreground">Matches catalog metadata</p>}
                  {matchPages.length > 0 && <div className="flex flex-wrap gap-2 text-sm"><span>Original PDF text:</span>{matchPages.map(page => <Link key={page} className="text-primary underline underline-offset-4" href={documentHref(record, page)}>Page {page}</Link>)}</div>}
                  {mentions.map(mention => <p key={mention.name} className="text-sm">{mention.name} — {mention.page ? <Link className="text-primary underline underline-offset-4" href={documentHref(record, mention.page)}>{mention.locator}, PDF page {mention.page}</Link> : <a className="text-primary underline underline-offset-4" href={record.source}>{mention.locator}</a>}</p>)}
                  <div className="flex flex-wrap gap-4 text-sm">
                    <Link className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" href={documentHref(record)}>{record.pdf ? 'Read document' : 'View citation'}<ArrowRight aria-hidden="true" className="size-4" /></Link>
                    <a className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline" href={record.source}>Official source<ArrowUpRight aria-hidden="true" className="size-4" /></a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {result.pageCount > 1 && <nav aria-label="Catalog pagination" className="flex flex-wrap items-center gap-3 text-sm">
            {result.page > 1 && <Link className={pageLink} href={catalogHref(query, result.page - 1)}>Previous page</Link>}
            <span className="font-mono text-muted-foreground">Page {result.page} of {result.pageCount}</span>
            {result.page < result.pageCount && <Link className={pageLink} href={catalogHref(query, result.page + 1)}>Next page</Link>}
          </nav>}
        </div>
      </div>
    </section>
  )
}
