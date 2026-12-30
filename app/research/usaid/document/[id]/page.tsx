import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { archiveLink, documentDetail, explorer, type Params } from '@/lib/usaid-research'
import { Pagination } from '../../search-workspace'
import { RecordCard, SourceLink } from '../../source-cards'

export default async function UsaidDocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const detail = documentDetail(id, query)
  if (!detail) notFound()
  const { doc, selected, cited, hits, recordPage } = detail
  const archive = archiveLink(doc.archive_path)

  return <div className="flex min-w-0 max-w-4xl flex-col gap-6">
    <Link href={explorer} className="inline-flex items-center gap-2 self-start font-mono text-sm text-primary hover:underline"><ArrowLeft aria-hidden="true" className="size-4" /> Back to explorer</Link>
    <header className="flex flex-col gap-3 border-y border-border py-6">
      <p className="flex flex-wrap items-center gap-3 font-mono text-sm text-muted-foreground"><Badge variant="outline">{doc.type || 'Source document'}</Badge>{doc.doc_id}<span>Data v1.2</span></p>
      <h1 className="break-words text-balance text-3xl font-semibold sm:text-5xl">{doc.title}</h1>
      <p className="break-words text-base leading-relaxed text-muted-foreground">{doc.description}</p>
      <p className="flex flex-wrap gap-3 font-mono text-sm text-muted-foreground">{doc.pages ? <span>{doc.pages} pages</span> : null}<span>{doc.row_count} cited rows</span><SourceLink url={doc.source_url} />{archive && <a href={archive} className="text-primary underline-offset-4 hover:underline">Upstream copy</a>}</p>
    </header>
    {selected && <section aria-label="Selected source page" className="flex flex-wrap items-center gap-4 border border-border bg-card p-4 text-card-foreground">
      <h2 className="font-semibold">Page {selected.page}</h2><span className="text-sm text-muted-foreground">{selected.source}</span><SourceLink url={doc.source_url} page={selected.page} />
    </section>}
    {cited && <section aria-labelledby="cited-record" className="flex min-w-0 flex-col gap-3"><h2 id="cited-record" className="text-xl font-semibold">Selected citation</h2><RecordCard hit={cited} detail /></section>}
    <section aria-labelledby="document-records" className="flex min-w-0 flex-col gap-3">
      <h2 id="document-records" className="text-xl font-semibold">Cited records in this document</h2>
      <p className="text-sm text-muted-foreground">Quotations are reproduced as extracted, with detected contact details redacted. Check page images for OCR and layout errors.</p>
      {hits.length ? <ul className="flex min-w-0 flex-col gap-3">{hits.map(hit => <li key={hit.uid}><RecordCard hit={hit} detail /></li>)}</ul> : <p>No cited research rows are available for this document.</p>}
      <Pagination page={recordPage} total={doc.row_count} href={page => `${explorer}/document/${doc.doc_id}?page=${page}`} />
    </section>
  </div>
}
