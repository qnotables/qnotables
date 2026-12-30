import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { catalog, explorer, grades } from '@/lib/usaid-research'

const analysisRepo = 'https://github.com/kevinnbass/usaid-files-analysis'
const dataRepo = 'https://github.com/kevinnbass/usaid-files-data'
const analysisVersion = `${analysisRepo}/blob/b118d010f74eec60e6f397099324bbb676b0b4dc`
const dataVersion = `${dataRepo}/blob/4ff51c3ec4a80bb3b843967123325e883c994ea4`
const link = 'text-primary underline underline-offset-4'
const tests = [
  ['T1', 'Asking platforms to remove, restrict or flag content', 90],
  ['T2', 'Monitoring what people, pages and outlets say', 235],
  ['T3', 'Paid or unattributed messaging to shift what audiences believe', 214],
  ['T4', 'Support to political actors abroad', 49],
  ['T5', 'Promoting USAID’s own image', 141],
  ['T6', 'Reaching or concerning audiences in the United States', 30],
] as const

export function ResearchNotes({ full = false }: { full?: boolean }) {
  return <section aria-labelledby="research-notes" className="flex min-w-0 flex-col gap-5 border border-border bg-card p-5 text-card-foreground sm:p-7">
    <div className="flex flex-col items-start gap-2">
      <Badge variant="outline" className="font-mono">{full ? 'Author’s analysis · v1.14' : 'Source notes · data v1.2'}</Badge>
      <h2 id="research-notes" className="text-2xl font-semibold">{full ? 'Six tests, two standards of fit' : 'How to read these records'}</h2>
      <p className="max-w-3xl text-base leading-relaxed text-muted-foreground">A row is a cited mention, not a unique activity or a finding of wrongdoing. Drafts and proposals are not evidence of completion. Printed amounts can recur or refer to larger awards; this explorer does not add them up.</p>
    </div>
    {full ? <>
      <p className="max-w-3xl text-base leading-relaxed">Kevin Bass chose the six tests before the research rows were written. Reviewers grouped rows into activities only when they found evidence that the records referred to the same activity. Independent language-model readers checked extracted quotations and classifications; OCR and earlier analyses have known errors.</p>
      <dl className="grid gap-2 sm:grid-cols-3">
        {[[363, 'Plain fit on at least one test'], [247, 'Strained or split fit only'], [610, 'Activities in the published analysis']].map(([value, label]) => (
          <div key={label} className="flex flex-col gap-1 border border-border bg-background p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-mono text-2xl font-semibold text-primary">{value}</dd></div>
        ))}
      </dl>
      <p className="text-sm leading-relaxed text-muted-foreground">These are the author&apos;s published activity counts, not explorer row counts or corrected estimates. One activity may be counted under more than one test.</p>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border font-mono text-muted-foreground"><tr><th scope="col" className="py-2">Test</th><th scope="col" className="px-3 py-2">What the test covers</th><th scope="col" className="py-2 text-right">Activities</th></tr></thead>
        <tbody>{tests.map(([code, name, count]) => <tr key={code} className="border-b border-border"><th scope="row" className="py-2 font-mono text-primary">{code}</th><td className="px-3 py-2">{name}</td><td className="py-2 text-right font-mono tabular-nums">{count}</td></tr>)}</tbody>
      </table>
      <div className="grid gap-3 sm:grid-cols-2">
        <a className="flex flex-col gap-1 border border-border bg-background p-4 hover:border-primary" href={`${analysisVersion}/figure/usaid_files_figure_plain_fit.png`}><span className={link}>Plain-fit figure</span><span className="text-sm text-muted-foreground">Original graphic for the 363 plain-fit activities.</span></a>
        <a className="flex flex-col gap-1 border border-border bg-background p-4 hover:border-primary" href={`${analysisVersion}/figure/usaid_files_figure.png`}><span className={link}>All-fits figure</span><span className="text-sm text-muted-foreground">Original graphic for all 610 activities, including split or strained fits.</span></a>
      </div>
      <p className="max-w-3xl text-base leading-relaxed text-muted-foreground">The published files are a selection, not a representative sample of USAID&apos;s work or budget. The <a className={link} href={`${analysisVersion}/KNOWN_ERRORS.md`}>author&apos;s errata</a> include merged table-cell quotations, dropped letters, missed evidence, and duplicate activities in the frozen catalogue. Data v1.2 corrected documentation and did not change the source rows or page text. Compare <a className={link} href={`${dataVersion}/CHANGES.md`}>data release notes</a> and the <a className={link} href={`${analysisVersion}/README.md#limits`}>full analysis limitations</a>.</p>
    </> : <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {catalog().status.map(({ grade, total }) => <div key={grade} className="border border-border bg-background p-3"><dt className="text-sm text-muted-foreground">{grades[grade]}</dt><dd className="font-mono text-lg">{total.toLocaleString('en-US')}</dd></div>)}
      </dl>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">Grades describe what each document shows: funded, done, proposed, or discussed. Search also covers extracted page text, which can include OCR or machine transcripts. See the <Link className={link} href={`${explorer}?view=analysis`}>methodology and known corrections</Link>.</p>
    </>}
    <footer className="flex flex-col gap-2 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
      <p>Compiled by <a className={link} href="https://github.com/kevinnbass">Kevin Bass (@kevinnbass)</a>. See the <a className={link} href={dataRepo}>data repository</a>, <a className={link} href={analysisRepo}>analysis repository</a>, and <a className={link} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> terms for the upstream tables, text and figures.</p>
      <p>QNotables adapted the material into a searchable interface, reformatted the analysis summary, shortened page excerpts, and redacted detected contact details. Third-party material in original documents retains its original copyright. See upstream <a className={link} href={`${dataVersion}/LICENSE.md`}>data and script notices</a> and <a className={link} href={`${analysisVersion}/LICENSE.md`}>analysis and script notices</a>; no upstream scripts are bundled.</p>
    </footer>
  </section>
}
