import { load } from "cheerio"

const livePage = "https://rumble.com/user/Qnotables/live"
const playerUrl = /^https:\/\/rumble\.com\/embed\/v[a-z0-9]+\/$/i

function findEmbedUrl(html: string) {
  const $ = load(html)
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      const metadata: unknown = JSON.parse($(script).text())
      for (const entry of Array.isArray(metadata) ? metadata : [metadata]) {
        if (entry?.["@type"] === "VideoObject" && typeof entry.embedUrl === "string" && playerUrl.test(entry.embedUrl)) {
          return entry.embedUrl
        }
      }
    } catch {
      continue
    }
  }
  return null
}

function configuredEmbedUrl() {
  const value = process.env.RUMBLE_EMBED_URL?.trim()
  if (!value) return null

  try {
    const url = new URL(value)
    if (url.origin !== "https://rumble.com" || url.username || url.password || url.hash) return null
    if (!/^\/embed\/v[a-z0-9]+\/?$/i.test(url.pathname)) return null
    return url.href
  } catch {
    return null
  }
}

export async function GET() {
  const embedUrl = configuredEmbedUrl()
  if (embedUrl) return Response.json({ embedUrl })

  try {
    const response = await fetch(livePage, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(5000),
    })
    if (response.ok) {
      return Response.json({ embedUrl: findEmbedUrl(await response.text()) })
    }
  } catch {
    return Response.json({ embedUrl: null }, { status: 502 })
  }
  return Response.json({ embedUrl: null }, { status: 502 })
}
