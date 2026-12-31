import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight, ArrowUpRight, Download } from 'lucide-react'
import { assetPath, displayDate, documentHref, explorer, pageNumber, pagesFor, records, type Params } from '@/lib/epstein-research'
import { pageMetadata } from '@/lib/seo'
import { DocumentViewer } from '../../document-viewer'

export function generateStaticParams() { return records.map(({ slug }) => ({ slug })) }
export const dynamicParams = false

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Params> }
export async function generateMetadata({ params }: Props) {
  const { slug } = await params
  const record = records.find(item => item.slug === slug)
  if (!record) notFound()
  return pageMetadata({ title: record.title, description: record.summary, path: documentHref(record) })
}

export default async function EpsteinDocument({ params, searchParams }: Props) {
  const { slug } = await params
  const index = records.findIndex(item => item.slug === slug)
  const record = records[index]
  if (!record) notFound()
  const pages = pagesFor(record)
  const page = Math.min(pages.length, pageNumber((await searchParams).page))
  const asset = `${assetPath}/${record.pdf}`
  const citation = `${record.agency}. ${record.title}. ${record.id} (${displayDate(record.date)})`
  const previous = records[index - 1]
  const next = records[index + 1]

  return <>
    <header className="flex flex-col gap-3 border-y border-border py-6">
      <Link className="inline-flex w-fit items-center gap-2 text-sm text-primary hover:underline" href={`${explorer}#catalog`}><ArrowLeft aria-hidden="true" className="size-4" /> Back to catalog</Link>
      <p className="font-mono text-sm text-primary">{record.id} / {record.collection}</p>
      <h1 className="text-balance font-heading text-4xl font-semibold tracking-tight sm:text-5xl">{record.title}</h1>
      <p className="max-w-2xl text-pretty leading-relaxed text-muted-foreground">{record.summary}</p>
      <div className="flex flex-wrap gap-3 text-sm">
        <a className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-border px-3 hover:border-primary hover:text-primary" href={record.source}>Official source <ArrowUpRight aria-hidden="true" className="size-4" /></a>
        {record.originalPdf && <a className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-border px-3 hover:border-primary hover:text-primary" href={record.originalPdf}>Original PDF <ArrowUpRight aria-hidden="true" className="size-4" /></a>}
        {record.pdf && <a className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-border px-3 hover:border-primary hover:text-primary" href={`${asset}.pdf`} download>Download PDF <Download aria-hidden="true" className="size-4" /></a>}
      </div>
    </header>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
      {record.pdf ? <DocumentViewer key={`${record.slug}:${page}`} asset={asset} pages={pages} initialPage={page} originalPdf={record.originalPdf} citation={citation} /> : (
        <section className="flex min-h-48 flex-col items-start justify-center gap-3 border border-border bg-card p-6" aria-label="Source access">
          <h2 className="font-heading text-xl font-semibold">Read on the official site</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">This record is cited here but not hosted or fully indexed by QNotables. The publisher provides the original format and any applicable access controls.</p>
          <a href={record.source} className="inline-flex items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4">Open official record <ArrowUpRight aria-hidden="true" className="size-4" /></a>
        </section>
      )}
      <aside aria-label="Record details" className="flex min-w-0 flex-col gap-3 self-start border border-border bg-card p-4 text-sm leading-relaxed">
        <h2 className="font-mono font-semibold uppercase tracking-wider">Source citation</h2>
        <p className="text-muted-foreground">{citation}.</p>
        <p className="text-muted-foreground">{record.pdf ? 'Official GovInfo copy. Page numbers refer to the PDF file, not the printed numbering.' : 'Original maintained by the publisher; search covers catalog metadata only.'}</p>
        {record.mentions && <div className="flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="font-semibold">Documented name references</h3>
          <ul className="flex flex-col gap-2">{record.mentions.map(mention => <li key={mention.name}>{mention.name} — {mention.page ? <Link className="text-primary underline" href={documentHref(record, mention.page)}>{mention.locator}, PDF page {mention.page}</Link> : <a className="text-primary underline" href={record.source}>{mention.locator}</a>}</li>)}</ul>
          <p className="text-muted-foreground">A name in a source does not imply wrongdoing.</p>
        </div>}
      </aside>
    </div>
    <nav aria-label="Adjacent documents" className="flex flex-wrap justify-between gap-4 border-t border-border pt-4 text-sm">
      {previous && <Link className="inline-flex items-center gap-2 text-primary hover:underline" href={documentHref(previous)}><ArrowLeft aria-hidden="true" className="size-4" /> Previous document: {previous.title}</Link>}
      {next && <Link className="inline-flex items-center gap-2 text-primary hover:underline" href={documentHref(next)}>Next document: {next.title} <ArrowRight aria-hidden="true" className="size-4" /></Link>}
    </nav>
  </>
}
