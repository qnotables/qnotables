import Link from 'next/link'
import { BookOpen, Database, FileText, ListFilter, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { catalog, explorer, filters, search, type Params } from '@/lib/usaid-research'
import { SearchWorkspace } from './search-workspace'
import { ResearchNotes } from './research-notes'

export default async function UsaidResearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const analysis = params.view === 'analysis'
  const index = catalog()
  const input = filters(params)
  const totals = [
    { label: 'Source documents', count: index.totals.documents, Icon: FileText },
    { label: 'Page text entries', count: index.totals.pages, Icon: Database },
    { label: 'Cited research rows', count: index.totals.rows, Icon: ListFilter },
  ]

  return (
    <>
      <header className="flex flex-col justify-between gap-6 border-y border-border py-7 lg:flex-row lg:items-end">
        <div className="flex max-w-2xl flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-sm uppercase tracking-widest text-primary">Research Explorer</span>
            <Badge variant="outline" className="font-mono">Data v1.2</Badge>
          </div>
          <h1 className="font-heading text-5xl font-semibold uppercase tracking-tight sm:text-6xl">USAID Files</h1>
          <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground">Search the released files and the research rows drawn from them. Follow each citation back to its source.</p>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-border border border-border bg-card text-card-foreground">
          {totals.map(({ label, count, Icon }) => (
            <div key={label} className="flex flex-col gap-2 px-2 py-3 sm:px-4">
              <Icon aria-hidden="true" className="size-4 text-primary" />
              <dd className="font-mono text-xl font-semibold sm:text-2xl">{count.toLocaleString('en-US')}</dd>
              <dt className="text-sm leading-snug text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
      </header>
      <nav aria-label="Research views" className="flex flex-wrap items-center gap-6 border-b border-border font-mono text-sm">
        <Link href={explorer} aria-current={analysis ? undefined : 'page'} className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary"><Search aria-hidden="true" className="size-4" /> Explore files</Link>
        <Link href={`${explorer}?view=analysis`} aria-current={analysis ? 'page' : undefined} className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary"><BookOpen aria-hidden="true" className="size-4" /> Author&apos;s analysis</Link>
      </nav>
      {analysis ? <ResearchNotes full /> : <>
        <SearchWorkspace input={input} index={index} result={search(input)} />
        <ResearchNotes />
      </>}
    </>
  )
}
