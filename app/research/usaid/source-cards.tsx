import Link from 'next/link'
import { ArrowUpRight, FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { activityLabel, explorer, grades, sourceLink, type PageHit, type RowHit } from '@/lib/usaid-research'

export function SourceLink({ url, page }: { url: string; page?: number | null }) {
  const href = sourceLink(url, page)
  if (!href) return null
  return <a href={href} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline" target="_blank" rel="noopener noreferrer">
    {page ? `Source page ${page}` : 'Original USAID file'}<ArrowUpRight aria-hidden="true" className="size-4 shrink-0" /><span className="sr-only"> (opens in a new tab)</span>
  </a>
}

function citation(hit: RowHit | PageHit) {
  const params = new URLSearchParams({ p: String(hit.page) })
  if (hit.kind === 'row') params.set('row', hit.uid)
  return `${explorer}/document/${hit.doc_id}?${params}`
}

export function RecordCard({ hit, detail = false }: { hit: RowHit; detail?: boolean }) {
  return <article className="flex min-w-0 flex-col gap-3 border border-border bg-card p-4 text-card-foreground sm:p-5">
    <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
      <Badge variant={hit.grade === 'A_funded' ? 'default' : hit.grade === 'B_done' ? 'secondary' : 'outline'}>{grades[hit.grade]}</Badge>
      <Badge variant="outline">{activityLabel(hit.activity)}</Badge>
      {hit.type && <span className="text-muted-foreground">{hit.type}</span>}
    </div>
    <div className="flex flex-col gap-1">
      {!detail && <h3 className="text-lg font-semibold"><Link href={citation(hit)} className="break-words hover:text-primary hover:underline">{hit.title}</Link></h3>}
      <p className="break-words text-base leading-relaxed">{hit.what}</p>
      {hit.country && <p className="break-words text-sm text-muted-foreground">{hit.country}</p>}
    </div>
    {hit.quote && <blockquote className="break-words whitespace-pre-line border-l-2 border-primary bg-background px-3 py-2 text-sm leading-relaxed text-foreground">{hit.quote}</blockquote>}
    {detail && hit.quote2 && <blockquote className="break-words whitespace-pre-line border-l-2 border-primary bg-background px-3 py-2 text-sm leading-relaxed text-foreground">{hit.quote2}</blockquote>}
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-sm text-muted-foreground">
      <span>Row {hit.uid}</span>
      <SourceLink url={hit.source_url} page={hit.page} />
      {detail && hit.quote2 && hit.quote2_page && hit.quote2_page !== hit.page && <SourceLink url={hit.source_url} page={hit.quote2_page} />}
      {!detail && <Link href={citation(hit)} className="text-primary underline-offset-4 hover:underline">Document details</Link>}
    </div>
  </article>
}

export function PageCard({ hit }: { hit: PageHit }) {
  return <article className="flex min-w-0 flex-col gap-3 border border-border bg-card p-4 text-card-foreground sm:p-5">
    <p className="flex flex-wrap items-center gap-2 font-mono text-sm text-muted-foreground"><FileText aria-hidden="true" className="size-4 text-primary" /> Page {hit.page} · {hit.source}</p>
    <h3 className="text-lg font-semibold"><Link href={citation(hit)} className="break-words hover:text-primary hover:underline">{hit.title}</Link></h3>
    {hit.passage && <blockquote className="break-words border-l-2 border-primary bg-background px-3 py-2 text-sm leading-relaxed text-foreground">{hit.passage}</blockquote>}
    <div className="flex flex-wrap items-center gap-4 font-mono text-sm"><SourceLink url={hit.source_url} page={hit.page} /><Link href={citation(hit)} className="text-primary underline-offset-4 hover:underline">Document details</Link></div>
  </article>
}
