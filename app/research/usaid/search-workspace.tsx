import Link from 'next/link'
import { ArrowLeft, ArrowRight, Search, SlidersHorizontal } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { activityLabel, catalog, explorer, filters, grades, resultLimit, search, searchLink } from '@/lib/usaid-research'
import { PageCard, RecordCard } from './source-cards'

const control = 'h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring'
const format = (value: number) => value.toLocaleString('en-US')

function FilterField({ label, name, value, choices, empty }: { label: string; name: string; value: string; choices: [string, string][]; empty: string }) {
  return <Field className="min-w-0 gap-1.5">
    <FieldLabel htmlFor={name}>{label}</FieldLabel>
    <select id={name} name={name} defaultValue={value} className={control}>
      <option value="">{empty}</option>
      {choices.map(([key, description]) => <option key={key} value={key}>{description}</option>)}
    </select>
  </Field>
}

export function Pagination({ page, total, href }: { page: number; total: number; href: (value: number) => string }) {
  const pages = Math.ceil(total / resultLimit)
  if (pages < 2) return null
  return <nav aria-label="Results pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-4">
    <span className="font-mono text-sm text-muted-foreground">Page {page} of {pages}</span>
    <div className="flex flex-wrap gap-2">
      {page > 1 && <Link className={buttonVariants({ variant: 'outline' })} href={href(page - 1)}><ArrowLeft data-icon="inline-start" /> Previous</Link>}
      {page < pages && <Link className={buttonVariants({ variant: 'outline' })} href={href(page + 1)}>Next <ArrowRight data-icon="inline-end" /></Link>}
    </div>
  </nav>
}

export function SearchWorkspace({ input, index, result }: { input: ReturnType<typeof filters>; index: ReturnType<typeof catalog>; result: ReturnType<typeof search> }) {
  const { hits, total, page } = result
  const pageMode = input.scope === 'pages'
  return (
    <div className="grid min-w-0 items-start gap-6 md:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <form action={explorer} method="get" key={searchLink(input)} className="flex min-w-0 flex-col gap-5 border border-border bg-card p-4 text-card-foreground sm:p-5" aria-label="Search USAID files">
        <h2 className="flex items-center gap-2 font-mono text-sm font-semibold uppercase tracking-wide"><SlidersHorizontal aria-hidden="true" className="size-4 text-primary" /> Search filters</h2>
        <FieldGroup className="gap-4">
          <Field className="gap-1.5">
            <FieldLabel htmlFor="usaid-q">Keywords</FieldLabel>
            <Input type="search" id="usaid-q" name="q" maxLength={120} defaultValue={input.q} placeholder="e.g. TikTok" aria-describedby="usaid-search-help" />
            <p id="usaid-search-help" className="text-sm text-muted-foreground">Matches all entered words.</p>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="scope">Search in</FieldLabel>
            <select id="scope" name="scope" defaultValue={input.scope} className={control}>
              <option value="rows">Cited records</option><option value="pages">Source page text</option>
            </select>
          </Field>
          <FilterField label="Country or region" name="country" value={input.country} choices={index.countries.map(value => [value, value])} empty="All countries and regions" />
          <FilterField label="Document type" name="type" value={input.type} choices={index.types.map(value => [value, value])} empty="All document types" />
          <FilterField label="Activity" name="activity" value={input.activity} choices={index.activities.map(value => [value, activityLabel(value)])} empty="All activities" />
          <FilterField label="Record status" name="grade" value={input.grade} choices={Object.entries(grades)} empty="All record statuses" />
        </FieldGroup>
        <Button type="submit" className="w-full"><Search data-icon="inline-start" /> Search files</Button>
        <Link href={explorer} className="self-center text-sm text-muted-foreground underline-offset-4 hover:underline">Clear filters</Link>
      </form>
      <section aria-labelledby="results-title" className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-col gap-1">
            <h2 id="results-title" className="text-2xl font-semibold">{pageMode ? 'Source pages' : 'Cited records'}</h2>
            <p className="text-sm text-muted-foreground">{input.error ? 'Search needs a correction.' : total ? `Showing ${format((page - 1) * resultLimit + 1)}–${format(Math.min(page * resultLimit, total))} of ${format(total)} ${pageMode ? 'page text entries' : 'records'}` : 'No matching results'}</p>
          </div>
          <div aria-label="Try a keyword" className="flex flex-wrap items-center gap-2">
            {['Facebook', 'TikTok', 'Ukraine'].map(q => <Link key={q} href={searchLink({ ...input, q, page: 1 })} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{q}</Link>)}
          </div>
        </div>
        {pageMode && <p className="text-sm leading-relaxed text-muted-foreground">A source page can have multiple text entries, such as OCR and a text layer. Country, activity, and status filters match cited rows on that page.</p>}
        {input.error ? <p role="alert" className="border border-border bg-card p-4 text-card-foreground">{input.error}</p> : !hits.length ?
          <div className="border border-border bg-card p-6 text-card-foreground"><p>Try fewer keywords or remove a filter.</p></div> :
          <ul className="flex min-w-0 flex-col gap-3">
            {hits.map(hit => <li key={hit.kind === 'row' ? hit.uid : hit.entry}>
              {hit.kind === 'row' ? <RecordCard hit={hit} /> : <PageCard hit={hit} />}
            </li>)}
          </ul>}
        <Pagination page={page} total={total} href={value => searchLink({ ...input, page: value })} />
      </section>
    </div>
  )
}
