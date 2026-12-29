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

export async function GET() {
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
