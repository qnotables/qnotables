"use client"

import Image from 'next/image'
import { ArrowLeft, ArrowRight, Maximize, Minus, Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'

const control = 'inline-flex min-h-10 min-w-10 items-center justify-center rounded-sm border border-border px-2 text-sm hover:border-primary hover:text-primary disabled:opacity-45'

export function DocumentViewer({ asset, pages, initialPage, originalPdf, citation }: {
  asset: string
  pages: { width: number; height: number; text: string }[]
  initialPage: number
  originalPdf?: string
  citation: string
}) {
  const [page, setPage] = useState(initialPage)
  const [zoom, setZoom] = useState(100)
  const [expanded, setExpanded] = useState(false)
  const [failed, setFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const selected = pages[page - 1]

  function goTo(value: number) {
    if (value < 1 || value > pages.length || value === page) return
    setFailed(false)
    setPage(value)
    const url = new URL(window.location.href)
    url.searchParams.set('page', String(value))
    url.hash = 'reader'
    window.history.replaceState(null, '', url)
  }

  function renderPage(inDialog: boolean) {
    return <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={control} aria-label="Previous PDF page" disabled={page === 1} onClick={() => goTo(page - 1)}><ArrowLeft aria-hidden="true" className="size-4" /></button>
          <span className="font-mono text-sm" aria-live="polite">Page {page} of {pages.length}</span>
          <button type="button" className={control} aria-label="Next PDF page" disabled={page === pages.length} onClick={() => goTo(page + 1)}><ArrowRight aria-hidden="true" className="size-4" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={control} aria-label="Zoom out" disabled={zoom <= 75} onClick={() => setZoom(value => value - 25)}><Minus aria-hidden="true" className="size-4" /></button>
          <span className="min-w-12 text-center font-mono text-sm" aria-live="polite">{zoom}%</span>
          <button type="button" className={control} aria-label="Zoom in" disabled={zoom >= 200} onClick={() => setZoom(value => value + 25)}><Plus aria-hidden="true" className="size-4" /></button>
          {inDialog ? <button type="button" className={control} aria-label="Close full-screen reader" onClick={() => dialog.current?.close()}><X aria-hidden="true" className="size-4" /></button> : <button type="button" className={control} aria-label="Open full-screen reader" onClick={() => { dialog.current?.showModal(); setExpanded(true) }}><Maximize aria-hidden="true" className="size-4" /></button>}
        </div>
      </div>
      <div className="min-h-52 flex-1 overflow-auto bg-muted p-3 sm:p-5" tabIndex={0} role="region" aria-label="Scrollable document page">
        {failed ? <p role="status" className="p-4">The page preview could not load. {originalPdf && <a className="text-primary underline" href={`${originalPdf}#page=${page}`}>Open the original PDF</a>}</p> : (
          <div className="mx-auto" style={{ width: `${zoom}%`, maxWidth: `${Math.round(720 * zoom / 100)}px` }}>
            <Image key={page} src={`${asset}-${page}.png`} width={selected.width} height={selected.height} sizes="(max-width: 768px) 100vw, 1041px" alt={`Facsimile of PDF page ${page}. Read the selectable page text below the viewer.`} className="h-auto w-full" onError={() => setFailed(true)} />
          </div>
        )}
      </div>
    </>
  }

  return (
    <section id="reader" aria-label="PDF reader" className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex max-h-[75dvh] min-h-72 flex-col overflow-hidden border border-border">{renderPage(false)}</div>
      <dialog ref={dialog} aria-label="Full-screen PDF reader" onClose={() => setExpanded(false)} className="inset-0 m-auto h-dvh max-h-none w-screen max-w-none border border-border bg-background text-foreground backdrop:bg-background/90 open:flex open:flex-col">
        {expanded && renderPage(true)}
      </dialog>
      <p className="border border-border bg-card p-3 text-sm text-muted-foreground"><strong className="text-foreground">Page citation:</strong> {citation}, PDF page {page}. {originalPdf && <a className="text-primary underline underline-offset-4" href={`${originalPdf}#page=${page}`}>Official PDF page {page}</a>}</p>
      <details className="border border-border bg-card p-3">
        <summary className="cursor-pointer text-sm font-semibold">Selectable text for page {page}</summary>
        <pre className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{selected.text || 'This page has no embedded text.'}</pre>
      </details>
    </section>
  )
}
