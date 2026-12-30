import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

export const metadata: Metadata = {
  title: 'USAID Files Research Explorer',
  description: 'Search a pinned collection of USAID documents and research records. Inspect original citations, methodology and limitations.',
}

export const runtime = 'nodejs'

export default function ResearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen tactical-grid">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-7 px-4 py-8 md:px-6 md:py-12">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-3 font-mono text-sm text-muted-foreground">
          <Link href="/archives" className="hover:text-foreground">Archives</Link><span aria-hidden="true">/</span>
          <Link href="/research/usaid" className="text-primary hover:underline">USAID Files</Link>
        </nav>
        {children}
      </main>
      <SiteFooter />
    </div>
  )
}
