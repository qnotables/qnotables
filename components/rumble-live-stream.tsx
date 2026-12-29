"use client"

import { useState } from "react"
import { ArrowUpRight, ChevronDown, Radio } from "lucide-react"
import useSWR from "swr"

const livePage = "https://rumble.com/user/Qnotables/live"

async function getLivePlayer(url: string): Promise<{ embedUrl: string | null }> {
  const response = await fetch(url)
  if (!response.ok) throw new Error("Rumble player unavailable")
  return response.json()
}

export function RumbleLiveStream() {
  const [open, setOpen] = useState(false)
  const { data, isLoading } = useSWR(open ? "/api/rumble-live" : null, getLivePlayer, {
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  })

  return (
    <details className="group mb-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-2 px-2 font-mono text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Radio aria-hidden="true" className="size-4" />
        Rumble Live
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
      </summary>
      {open && (
        <div className="mt-2 max-w-5xl overflow-hidden border border-border bg-card text-card-foreground">
          {data?.embedUrl ? (
            <iframe
              src={data.embedUrl}
              title="QNotables live player on Rumble"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="block aspect-video w-full border-0"
            />
          ) : (
            <p role="status" className="p-4 text-sm text-muted-foreground">
              {isLoading ? "Loading Rumble player…" : "The inline player is unavailable. You can check the live page on Rumble."}
            </p>
          )}
          <div className="flex justify-end border-t border-border px-4 py-3">
            <a href={livePage} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-4">
              Watch on Rumble <span className="sr-only">(opens in a new tab)</span>
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          </div>
        </div>
      )}
    </details>
  )
}
