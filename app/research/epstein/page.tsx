import Link from 'next/link'
import { ArrowUpRight, BookOpen, FileText, Landmark } from 'lucide-react'
import { pageMetadata } from '@/lib/seo'
import { catalogQuery, dojLibrary, explorer, pageNumber, records, searchCatalog, type Params } from '@/lib/epstein-research'
import { Catalog } from './catalog'

export const metadata = pageMetadata({ title: 'Epstein Files Research Explorer', description: 'Explore a reviewed selection of official legislative, court, and DOJ records with original sources and page citations.', path: explorer })

export default async function EpsteinExplorer({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const query = catalogQuery(params)
  const result = searchCatalog(query, pageNumber(params.page))
  return (
    <>
      <header className="flex flex-col justify-between gap-6 border-y border-border py-7 lg:flex-row lg:items-end">
        <div className="flex max-w-2xl flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-3 font-mono text-sm uppercase tracking-widest text-primary">
            Research Explorer <span className="border border-border px-2 py-1 text-muted-foreground">Reviewed edition</span>
          </div>
          <h1 className="text-balance font-heading text-5xl font-semibold uppercase tracking-tight sm:text-6xl">Epstein Files</h1>
          <p className="max-w-xl text-pretty leading-relaxed text-muted-foreground">Search a reviewed selection of government records. Read legislative PDFs page by page, check citations, and follow each record back to its official publisher.</p>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-border border border-border bg-card">
          {[{ label: 'Catalog records', value: records.length, Icon: FileText }, { label: 'Readable PDFs', value: records.filter(record => record.pdf).length, Icon: BookOpen }, { label: 'Official publishers', value: new Set(records.map(record => record.agency)).size, Icon: Landmark }].map(({ label, value, Icon }) => (
            <div key={label} className="flex flex-col gap-2 px-3 py-3 sm:px-4">
              <Icon aria-hidden="true" className="size-4 text-primary" />
              <dd className="font-mono text-xl font-semibold sm:text-2xl">{value}</dd>
              <dt className="text-sm leading-snug text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
      </header>
      <aside aria-label="Coverage and interpretation" className="flex flex-col gap-2 border border-border bg-card p-4 text-sm leading-relaxed text-muted-foreground">
        <p><strong className="text-foreground">Reviewed subset, not the full DOJ release.</strong> Search covers catalog descriptions and original text in the hosted legislative PDFs. No OCR, automated classifications, or image recognition are used. A name appearing in a record does not imply wrongdoing.</p>
        <div className="flex flex-wrap gap-4">
          <a className="inline-flex items-center gap-1 text-primary underline underline-offset-4" href={dojLibrary}>Official DOJ library <ArrowUpRight aria-hidden="true" className="size-4" /></a>
          <Link className="text-primary underline underline-offset-4" href="/research/usaid">USAID Files explorer</Link>
        </div>
      </aside>
      <Catalog query={query} result={result} />
    </>
  )
}
