"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isAdminEmail } from "@/lib/admin"
import { checkPublishingDocument } from "@/lib/embed-trust"
import { isApprovedIframeSrc } from "@/lib/media-utils"
import {
  parseTags,
  serializeTags,
  buildExcerpt,
  generateThreadSlug,
  normalizeDeskSlug,
  checkTitleQuality,
} from "@/lib/forum-utils"
import {
  checkRateLimit,
  sanitizeBody,
  containsScriptTags,
  containsUnsafeHtml,
  hasTooManyEmbeds,
  isNewUser,
  flagBodyAutomatic,
  stripMediaFromBody,
  SPAM_LIMITS,
} from "@/lib/forum-spam-guard"

const THREAD_TITLE_MAX = 140
const THREAD_BODY_MAX = 20_000
const THREAD_SOURCE_URL_MAX = 2_048

const ALLOWED_TIPTAP_NODES = new Set([
  "doc", "paragraph", "text", "heading", "bulletList", "orderedList", "listItem",
  "blockquote", "codeBlock", "hardBreak", "horizontalRule", "image", "videoBlock", "embedBlock", "publishingEmbed",
])

async function notifySlackAboutForumReply({
  authorName,
  body,
  imageUrls,
  threadSlug,
  threadTitle,
}: {
  authorName: string
  body: string
  imageUrls: string[]
  threadSlug?: string
  threadTitle?: string
}) {
  const webhookUrl = process.env.SLACK_TOWN_HALL_WEBHOOK_URL
  if (!webhookUrl) return

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.qnotables.ai"
  const threadLink = threadSlug ? `\n${siteUrl}/forum/${threadSlug}` : ""
  const text = [
    "New forum reply",
    threadTitle ? `Thread: ${threadTitle}` : null,
    `Author: ${authorName}`,
    body.slice(0, 1_500),
  ].filter(Boolean).join("\n") + threadLink

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        blocks: [
          { type: "section", text: { type: "mrkdwn", text } },
          ...imageUrls.slice(0, 10).map((imageUrl) => ({
            type: "image",
            image_url: imageUrl,
            alt_text: `Image shared by ${authorName}`,
          })),
        ],
      }),
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) console.error("Slack forum-reply notification failed", response.status)
  } catch (error) {
    console.error("Slack forum-reply notification failed", error)
  }
}

async function notifySlackAboutForumThread({
  authorName,
  title,
  body,
  imageUrls,
  threadSlug,
}: {
  authorName: string
  title: string
  body: string
  imageUrls: string[]
  threadSlug: string
}) {
  const webhookUrl = process.env.SLACK_TOWN_HALL_WEBHOOK_URL
  if (!webhookUrl) return

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.qnotables.ai"
  const text = [
    "New forum post",
    `Title: ${title}`,
    `Author: ${authorName}`,
    body.slice(0, 1_500),
    `${siteUrl}/forum/${threadSlug}`,
  ].join("\n")

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        blocks: [
          { type: "section", text: { type: "mrkdwn", text } },
          ...imageUrls.slice(0, 10).map((imageUrl) => ({
            type: "image",
            image_url: imageUrl,
            alt_text: `Image shared by ${authorName}`,
          })),
        ],
      }),
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) console.error("Slack forum-post notification failed", response.status)
  } catch (error) {
    console.error("Slack forum-post notification failed", error)
  }
}

function collectMediaUrls(document: unknown, types = ["image", "videoBlock"]): string[] {
  const urls = new Set<string>()
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return
    const item = node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
    if (types.includes(item.type ?? "")) {
      const src = item.attrs?.src
      if (typeof src === "string" && src.startsWith("https://")) urls.add(src)
    }
    item.content?.forEach(walk)
  }
  walk(document)
  return [...urls]
}

function parseRichContent(raw: string, format: string) {
  if (raw.length > THREAD_BODY_MAX) throw new Error("The post body is too long.")
  const checked = checkPublishingDocument(raw, true)
  if (checked.error) throw new Error(checked.error)
  if (format !== "tiptap") {
    if (checked.hasEmbeds) throw new Error("Embeds require the rich-text editor.")
    const clean = sanitizeBody(raw)
    return { body: clean, contentJson: null, plainText: clean.replace(/<[^>]*>/g, " "), hasHtml: false }
  }

  let document: unknown
  try {
    document = JSON.parse(raw)
  } catch {
    throw new Error("The rich-text document is invalid. Please refresh and try again.")
  }

  if (!document || typeof document !== "object" || (document as { type?: string }).type !== "doc") {
    throw new Error("The rich-text document is invalid.")
  }

  const textParts: string[] = []
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") throw new Error("Invalid editor content.")
    const item = node as { type?: string; text?: string; content?: unknown[]; attrs?: Record<string, unknown> }
    if (!item.type || !ALLOWED_TIPTAP_NODES.has(item.type)) throw new Error("Unsupported editor content.")
    if (item.type === "text" && typeof item.text === "string") textParts.push(item.text)
    if (item.attrs) {
      for (const key of ["src", "originalUrl", "embedUrl"] as const) {
        const value = item.attrs[key]
        if (typeof value === "string" && value && !/^https:\/\//i.test(value)) {
          throw new Error("Media and embed URLs must use HTTPS.")
        }
      }
      if (item.type === "embedBlock") {
        const embedUrl = item.attrs.embedUrl
        if (typeof embedUrl !== "string" || !isApprovedIframeSrc(embedUrl)) {
          throw new Error("That embed provider is not approved for Town Hall posts.")
        }
      }
    }
    item.content?.forEach(walk)
  }
  walk(document)

  const plainText = textParts.join(" ").replace(/\s+/g, " ").trim()
  return { body: JSON.stringify(document), contentJson: document, plainText, hasHtml: checked.hasHtml }
}

export async function createThread(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim()
  const rawBody = String(formData.get("body") ?? "").trim()
  const category = String(formData.get("category") ?? "").trim() || null
  const desk = normalizeDeskSlug(String(formData.get("desk") ?? category ?? "other"))
  const rawTags = String(formData.get("tags") ?? "").trim()
  const source_url = String(formData.get("source_url") ?? "").trim() || null
  const intent = String(formData.get("intent") ?? "publish")
  const status = intent === "draft" ? "draft" : "published"
  const contentFormat = String(formData.get("content_format") ?? "markdown")
  const tags = rawTags ? serializeTags(parseTags(rawTags)) : null

  if (title.length > THREAD_TITLE_MAX || rawBody.length > THREAD_BODY_MAX || rawTags.length > 200) {
    return { error: "One or more fields exceed the allowed length." }
  }
  if (source_url) {
    if (source_url.length > THREAD_SOURCE_URL_MAX) return { error: "Source URL is too long." }
    try {
      const parsedSource = new URL(source_url)
      if (!/^https?:$/i.test(parsedSource.protocol)) return { error: "Source URL must use http or https." }
    } catch {
      return { error: "Enter a valid source URL." }
    }
  }
  let richContent: ReturnType<typeof parseRichContent>
  try {
    richContent = parseRichContent(rawBody, contentFormat)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Invalid post content." }
  }

  if (title.length < 4 || richContent.plainText.length < 4) {
    return { error: "Title and body must each be at least 4 characters." }
  }
  const titleIssue = checkTitleQuality(title)
  if (titleIssue) return { error: titleIssue }

  // Hard safety checks — no sanitizing, just reject
  if (containsScriptTags(rawBody) || containsScriptTags(title)) {
    return { error: "Post contains disallowed content." }
  }
  if (containsUnsafeHtml(rawBody)) {
    return { error: "Post contains unsafe HTML." }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to post." }
  if (richContent.hasHtml && !isAdminEmail(user.email)) return { error: "Custom HTML is restricted to administrators." }

  // Rate limit: 1 post per 30 s
  const rl = checkRateLimit(user.id, "post", SPAM_LIMITS.POST_COOLDOWN_MS, 1)
  if (!rl.allowed) {
    const secs = Math.ceil(rl.retryAfterMs / 1000)
    return { error: `Posting too fast. Please wait ${secs}s before posting again.` }
  }

  // Load site settings for per-site limits
  const admin = createAdminClient()
  const { data: settings } = await admin
    .from("site_settings")
    .select("forum_max_links, forum_max_embeds, forum_moderation_mode")
    .eq("id", 1)
    .maybeSingle()

  const maxEmbeds = settings?.forum_max_embeds ?? SPAM_LIMITS.MAX_EMBEDS_PER_POST
  const moderationMode = settings?.forum_moderation_mode ?? false

  const embedCheck = hasTooManyEmbeds(rawBody, maxEmbeds)
  if (!embedCheck.ok) {
    return { error: `Too many embeds (${embedCheck.count}). Maximum allowed: ${embedCheck.max}.` }
  }

  const body = richContent.body

  // Check if user is new — for moderation queue
  const { data: profile } = await supabase
    .from("profiles")
    .select("created_at, post_count, display_name")
    .eq("id", user.id)
    .maybeSingle()

  const userIsNew = isNewUser(profile ?? {})
  const isPending = moderationMode && userIsNew

  const now = new Date().toISOString()
  const slug = generateThreadSlug(title, crypto.randomUUID())
  const excerpt = buildExcerpt(richContent.plainText, 200)
  const { data, error } = await supabase
    .from("forum_threads")
    .insert({
      title,
      body,
      excerpt,
      slug,
      author_id: user.id,
      category,
      desk,
      tags,
      source_url,
      status,
      content_format: contentFormat,
      content_json: richContent.contentJson,
      content_version: 1,
      is_pending: isPending,
      last_activity_at: now,
      updated_at: now,
      published_at: status === "published" ? now : null,
    })
    .select("id, slug")
    .single()

  if (error) return { error: error.message }

  const mediaUrls = collectMediaUrls(richContent.contentJson)
  if (mediaUrls.length > 0) {
    const { error: attachmentError } = await supabase
      .from("forum_attachments")
      .update({ thread_id: data.id, status: "active", attached_at: now, updated_at: now })
      .eq("owner_id", user.id)
      .eq("status", "orphaned")
      .in("url", mediaUrls)
    if (attachmentError) return { error: "Thread was saved, but its uploaded media could not be attached." }
  }

  if (status === "published") {
    await notifySlackAboutForumThread({
      authorName: profile?.display_name || "Anonymous",
      title,
      body: richContent.plainText,
      imageUrls: collectMediaUrls(richContent.contentJson, ["image"]),
      threadSlug: data.slug || data.id,
    })
  }

  // Auto-flag if body looks spammy (even if not hard-rejected)
  const flagReason = flagBodyAutomatic(body, maxEmbeds)
  if (flagReason) {
    await admin.from("moderation_flags").insert({
      content_type: "forum_thread",
      content_id: data.id,
      reason: flagReason,
      status: "open",
      auto_flagged: true,
    })
  }

  revalidatePath("/forum")

  if (status === "draft") {
    return { error: null, draft: true, id: data.id, slug: data.slug, message: "Draft saved." }
  }
  if (isPending) {
    return { error: null, pending: true, message: "Your post is pending review by a moderator." }
  }

  redirect(`/forum/${data.slug || data.id}`)
}

export async function updateThread(formData: FormData) {
  const id = String(formData.get("thread_id") ?? "")
  const title = String(formData.get("title") ?? "").trim()
  const rawBody = String(formData.get("body") ?? "").trim()
  const category = String(formData.get("category") ?? "").trim() || null
  const desk = normalizeDeskSlug(String(formData.get("desk") ?? category ?? "other"))
  const rawTags = String(formData.get("tags") ?? "").trim()
  const tags = rawTags ? serializeTags(parseTags(rawTags)) : null
  const contentFormat = String(formData.get("content_format") ?? "markdown")
  const expectedVersion = Number(formData.get("content_version") ?? 1)
  let richContent: ReturnType<typeof parseRichContent>
  try {
    richContent = parseRichContent(rawBody, contentFormat)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Invalid post content." }
  }

  if (!id) return { error: "Missing thread." }
  if (title.length < 4 || richContent.plainText.length < 4) {
    return { error: "Title and body must each be at least 4 characters." }
  }
  const titleIssue = checkTitleQuality(title)
  if (titleIssue) return { error: titleIssue }
  if (containsScriptTags(rawBody) || containsUnsafeHtml(rawBody)) {
    return { error: "Post contains unsafe content." }
  }
  const body = richContent.body

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to edit." }
  if (richContent.hasHtml && !isAdminEmail(user.email)) return { error: "Custom HTML is restricted to administrators." }

  const { data: current } = await supabase
    .from("forum_threads")
    .select("slug, body, content_json, content_format, content_version, status, is_pending, is_soft_deleted")
    .eq("id", id)
    .eq("author_id", user.id)
    .maybeSingle()
  if (!current) return { error: "You do not have permission to edit this thread." }
  if (current.content_version !== expectedVersion) {
    return { error: "This thread changed in another tab. Reload before saving.", conflict: true }
  }

  const publishDraft = formData.get("intent") === "publish"
  if (publishDraft && (current.status !== "draft" || current.is_soft_deleted)) return { error: "Only an active draft can be published." }

  const admin = createAdminClient()
  const { data: settings, error: settingsError } = await admin.from("site_settings")
    .select("forum_max_embeds, forum_moderation_mode").eq("id", 1).maybeSingle()
  if (publishDraft && settingsError) return { error: "Could not check publishing settings. Try again." }
  const embedCheck = hasTooManyEmbeds(body, settings?.forum_max_embeds ?? SPAM_LIMITS.MAX_EMBEDS_PER_POST)
  if (!embedCheck.ok) return { error: `Too many embeds (${embedCheck.count}). Maximum allowed: ${embedCheck.max}.` }

  let pendingPublication = Boolean(current.is_pending)
  if (publishDraft) {
    const rate = checkRateLimit(user.id, "post", SPAM_LIMITS.POST_COOLDOWN_MS, 1)
    if (!rate.allowed) return { error: `Posting too fast. Please wait ${Math.ceil(rate.retryAfterMs / 1000)}s before publishing.` }
    if (settings?.forum_moderation_mode) {
      const { data: profile, error } = await supabase.from("profiles").select("created_at, post_count").eq("id", user.id).maybeSingle()
      if (error) return { error: "Could not check moderation eligibility. Try again." }
      pendingPublication ||= isNewUser(profile ?? {})
    }
  }

  const { error: revisionError } = await supabase.from("forum_revisions").insert({
    content_type: "thread",
    content_id: id,
    author_id: user.id,
    body: current.body ?? "",
    content_json: current.content_json,
    content_format: current.content_format ?? "markdown",
    content_version: current.content_version ?? 1,
  })
  if (revisionError) return { error: revisionError.message }

  const { data: updated, error } = await supabase
    .from("forum_threads")
    .update({
      title,
      body,
      content_json: richContent.contentJson,
      content_format: contentFormat,
      content_version: expectedVersion + 1,
      excerpt: buildExcerpt(richContent.plainText, 200),
      ...(publishDraft ? { status: "published", published_at: new Date().toISOString(), is_pending: pendingPublication } : {}),
      category,
      desk,
      tags,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("author_id", user.id)
    .eq("content_version", expectedVersion)
    .select("id")
    .maybeSingle()

  if (error) return { error: error.message }
  if (!updated) return { error: "This thread changed in another tab. Reload before saving.", conflict: true }

  const mediaUrls = collectMediaUrls(richContent.contentJson)
  if (mediaUrls.length > 0) {
    const { error: attachmentError } = await supabase
      .from("forum_attachments")
      .update({ thread_id: id, status: "active", attached_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("owner_id", user.id)
      .eq("status", "orphaned")
      .in("url", mediaUrls)
    if (attachmentError) return { error: "Thread was saved, but its uploaded media could not be attached." }
  }

  revalidatePath(`/forum/${id}`)
  if (current.slug) revalidatePath(`/forum/${current.slug}`)
  revalidatePath("/forum")
  revalidatePath("/")
  if (publishDraft) revalidatePath("/dashboard/moderation")
  return { error: null, body, pending: publishDraft && pendingPublication }
}

export async function deleteThread(formData: FormData) {
  const id = String(formData.get("thread_id") ?? "")
  if (!id) return { error: "Missing thread." }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to delete." }

  const { error } = await supabase
    .from("forum_threads")
    .delete()
    .eq("id", id)
    .eq("author_id", user.id)

  if (error) return { error: error.message }

  revalidatePath("/forum")
  redirect("/forum")
}

export async function updateDisplayName(formData: FormData) {
  const displayName = String(formData.get("display_name") ?? "").trim()

  if (displayName.length < 2 || displayName.length > 32) {
    return { error: "Display name must be between 2 and 32 characters." }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in." }

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName })
    .eq("id", user.id)

  if (error) return { error: error.message }

  revalidatePath(`/u/${user.id}`)
  revalidatePath("/forum")
  return { error: null }
}

export async function createReply(formData: FormData) {
  const threadId = String(formData.get("thread_id") ?? "")
  const rawBody = String(formData.get("body") ?? "").trim()
  const parentReplyId = String(formData.get("parent_reply_id") ?? "") || null
  const contentFormat = String(formData.get("content_format") ?? "markdown")
  let richContent: ReturnType<typeof parseRichContent>
  try {
    richContent = parseRichContent(rawBody, contentFormat)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Invalid reply content." }
  }

  if (!threadId) return { error: "Missing thread." }
  if (richContent.plainText.length < 2) return { error: "Reply is too short." }

  // Hard safety checks
  if (containsScriptTags(rawBody)) return { error: "Reply contains disallowed content." }
  if (containsUnsafeHtml(rawBody)) return { error: "Reply contains unsafe HTML." }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to reply." }
  if (richContent.hasHtml && !isAdminEmail(user.email)) return { error: "Custom HTML is restricted to administrators." }

  // Rate limit: 1 reply per 30 s
  const rl = checkRateLimit(user.id, "post", SPAM_LIMITS.POST_COOLDOWN_MS, 1)
  if (!rl.allowed) {
    const secs = Math.ceil(rl.retryAfterMs / 1000)
    return { error: `Posting too fast. Please wait ${secs}s before replying again.` }
  }

  // Load the target thread and validate any parent before accepting content.
  const admin = createAdminClient()
  const { data: thread } = await admin
    .from("forum_threads")
    .select("id, title, slug, is_locked, is_soft_deleted, status")
    .eq("id", threadId)
    .maybeSingle()

  if (!thread || thread.is_soft_deleted || thread.status !== "published") {
    return { error: "This thread is not available for replies." }
  }
  if (thread.is_locked) return { error: "This thread is locked." }

  if (parentReplyId) {
    const { data: parentReply } = await admin
      .from("forum_replies")
      .select("id, thread_id, is_hidden, is_pending")
      .eq("id", parentReplyId)
      .maybeSingle()

    if (
      !parentReply ||
      parentReply.thread_id !== threadId ||
      parentReply.is_hidden ||
      parentReply.is_pending
    ) {
      return { error: "The comment you are replying to is no longer available." }
    }
  }

  // Load per-site limits
  const { data: settings } = await admin
    .from("site_settings")
    .select("forum_max_links, forum_max_embeds, forum_moderation_mode")
    .eq("id", 1)
    .maybeSingle()

  const maxEmbeds = settings?.forum_max_embeds ?? SPAM_LIMITS.MAX_EMBEDS_PER_POST
  const moderationMode = settings?.forum_moderation_mode ?? false

  const embedCheck = hasTooManyEmbeds(rawBody, maxEmbeds)
  if (!embedCheck.ok) {
    return { error: `Too many embeds (${embedCheck.count}). Maximum allowed: ${embedCheck.max}.` }
  }

  const body = richContent.body

  // Check new-user status
  const { data: profile } = await supabase
    .from("profiles")
    .select("created_at, post_count, display_name")
    .eq("id", user.id)
    .maybeSingle()

  const isPending = moderationMode && isNewUser(profile ?? {})

  const { data: replyData, error } = await supabase
    .from("forum_replies")
    .insert({
      thread_id: threadId,
      body,
      author_id: user.id,
      parent_reply_id: parentReplyId,
      content_format: contentFormat,
      content_json: richContent.contentJson,
      content_version: 1,
      is_pending: isPending,
    })
    .select("id")
    .single()

  if (error) return { error: error.message }

  const mediaUrls = collectMediaUrls(richContent.contentJson)
  if (mediaUrls.length > 0 && replyData?.id) {
    const now = new Date().toISOString()
    const { error: attachmentError } = await supabase
      .from("forum_attachments")
      .update({ reply_id: replyData.id, status: "active", attached_at: now, updated_at: now })
      .eq("owner_id", user.id)
      .eq("status", "orphaned")
      .in("url", mediaUrls)
    if (attachmentError) return { error: "Reply was saved, but its uploaded media could not be attached." }
  }

  // Auto-flag
  const flagReason = flagBodyAutomatic(body, maxEmbeds)
  if (flagReason && replyData?.id) {
    await admin.from("moderation_flags").insert({
      content_type: "forum_reply",
      content_id: replyData.id,
      reason: flagReason,
      status: "open",
      auto_flagged: true,
    })
  }

  await notifySlackAboutForumReply({
    authorName: profile?.display_name || "Anonymous",
    body: richContent.plainText,
    imageUrls: collectMediaUrls(richContent.contentJson, ["image"]),
    threadSlug: thread?.slug,
    threadTitle: thread?.title,
  })

  if (!isPending) {
    const { count } = await admin
      .from("forum_replies")
      .select("id", { count: "exact", head: true })
      .eq("thread_id", threadId)
      .eq("is_hidden", false)
      .eq("is_pending", false)

    await admin
      .from("forum_threads")
      .update({
        reply_count: count ?? 0,
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", threadId)
  }

  revalidatePath(`/forum/${thread.slug || threadId}`)
  if (thread.slug) revalidatePath(`/forum/${threadId}`)
  if (isPending) {
    return { error: null, pending: true, message: "Your reply is pending review by a moderator." }
  }
  return { error: null }
}

export async function updateReply(formData: FormData) {
  const replyId = String(formData.get("reply_id") ?? "")
  const rawBody = String(formData.get("body") ?? "").trim()
  const contentFormat = String(formData.get("content_format") ?? "markdown")
  const expectedVersion = Number(formData.get("content_version") ?? 1)
  let richContent: ReturnType<typeof parseRichContent>
  try {
    richContent = parseRichContent(rawBody, contentFormat)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Invalid reply content." }
  }
  if (!replyId) return { error: "Missing reply." }
  if (richContent.plainText.length < 2) return { error: "Reply is too short." }
  if (containsScriptTags(rawBody) || containsUnsafeHtml(rawBody)) {
    return { error: "Reply contains unsafe content." }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to edit." }
  if (richContent.hasHtml && !isAdminEmail(user.email)) return { error: "Custom HTML is restricted to administrators." }

  const { data: reply } = await supabase
    .from("forum_replies")
    .select("thread_id, author_id, body, content_json, content_format, content_version")
    .eq("id", replyId)
    .maybeSingle()

  if (!reply || reply.author_id !== user.id) {
    return { error: "You do not have permission to edit this reply." }
  }

  const { data: thread } = await supabase
    .from("forum_threads")
    .select("is_locked")
    .eq("id", reply.thread_id)
    .maybeSingle()
  if (thread?.is_locked) return { error: "This thread is locked." }

  if (reply.content_version !== expectedVersion) {
    return { error: "This reply changed in another tab. Reload before saving your edits.", conflict: true }
  }

  const { data: settings } = await createAdminClient().from("site_settings").select("forum_max_embeds").eq("id", 1).maybeSingle()
  const embedCheck = hasTooManyEmbeds(richContent.body, settings?.forum_max_embeds ?? SPAM_LIMITS.MAX_EMBEDS_PER_POST)
  if (!embedCheck.ok) return { error: `Too many embeds (${embedCheck.count}). Maximum allowed: ${embedCheck.max}.` }

  const { error: revisionError } = await supabase.from("forum_revisions").insert({
    content_type: "reply",
    content_id: replyId,
    author_id: user.id,
    body: reply.body ?? "",
    content_json: reply.content_json,
    content_format: reply.content_format ?? "markdown",
    content_version: reply.content_version ?? 1,
  })
  if (revisionError) return { error: revisionError.message }

  const body = richContent.body
  const { data: updated, error } = await supabase
    .from("forum_replies")
    .update({
      body,
      content_json: richContent.contentJson,
      content_format: contentFormat,
      content_version: expectedVersion + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", replyId)
    .eq("author_id", user.id)
    .eq("content_version", expectedVersion)
    .select("id")
    .maybeSingle()

  if (error) return { error: error.message }
  if (!updated) return { error: "This reply changed in another tab. Reload before saving.", conflict: true }
  revalidatePath(`/forum/${reply.thread_id}`)
  return { error: null }
}

/** Best-effort view counter. Uses the service client so anonymous views count. */
export async function incrementThreadViewCount(threadId: string) {
  if (!threadId) return { error: "Missing thread." }
  const admin = createAdminClient()
  const { data: thread, error: readError } = await admin
    .from("forum_threads")
    .select("view_count")
    .eq("id", threadId)
    .eq("status", "published")
    .maybeSingle()

  if (readError || !thread) return { error: readError?.message ?? "Thread not found." }
  const { error } = await admin
    .from("forum_threads")
    .update({ view_count: Math.max(0, Number(thread.view_count) || 0) + 1 })
    .eq("id", threadId)

  return { error: error?.message ?? null }
}

// ─── Rich-media moderation actions ───────────────────────────────────────────

/** Strip all embedded images/video/embeds from a thread body (admin only). */
export async function removeThreadMedia(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { data: thread } = await supabase
    .from("forum_threads")
    .select("body")
    .eq("id", threadId)
    .maybeSingle()

  if (!thread) return { error: "Thread not found." }

  const cleanBody = stripMediaFromBody(thread.body ?? "")
  const { error } = await supabase
    .from("forum_threads")
    .update({ body: cleanBody, content_json: null, content_format: "markdown" })
    .eq("id", threadId)

  if (error) return { error: error.message }
  await supabase
    .from("forum_attachments")
    .update({ status: "hidden", updated_at: new Date().toISOString() })
    .eq("thread_id", threadId)
    .eq("status", "active")
  await supabase.from("forum_audit_logs").insert({
    actor_id: user.id,
    action: "thread_media_hidden",
    target_type: "thread",
    target_id: threadId,
  })
  revalidatePath(`/forum/${threadId}`)
  revalidatePath("/forum")
  return { error: null, cleanBody }
}

/** Strip all embedded images/video/embeds from a reply body (admin only). */
export async function removeReplyMedia(replyId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { data: reply } = await supabase
    .from("forum_replies")
    .select("body, thread_id")
    .eq("id", replyId)
    .maybeSingle()

  if (!reply) return { error: "Reply not found." }

  const cleanBody = stripMediaFromBody(reply.body ?? "")
  const { error } = await supabase
    .from("forum_replies")
    .update({ body: cleanBody, content_json: null, content_format: "markdown" })
    .eq("id", replyId)

  if (error) return { error: error.message }
  await supabase
    .from("forum_attachments")
    .update({ status: "hidden", updated_at: new Date().toISOString() })
    .eq("reply_id", replyId)
    .eq("status", "active")
  await supabase.from("forum_audit_logs").insert({
    actor_id: user.id,
    action: "reply_media_hidden",
    target_type: "reply",
    target_id: replyId,
  })
  if (reply.thread_id) revalidatePath(`/forum/${reply.thread_id}`)
  return { error: null, cleanBody }
}

/** Approve a pending thread (admin only). */
export async function approveThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_pending: false })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath("/forum")
  revalidatePath("/dashboard/moderation")
  return { error: null }
}

/** Reject a pending thread by soft-deleting it (admin only). */
export async function rejectThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_soft_deleted: true, is_pending: false })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath("/forum")
  revalidatePath("/dashboard/moderation")
  return { error: null }
}

/** Approve a pending reply (admin only). */
export async function approveReply(replyId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { data: reply } = await supabase
    .from("forum_replies")
    .select("thread_id")
    .eq("id", replyId)
    .maybeSingle()

  const { error } = await supabase
    .from("forum_replies")
    .update({ is_pending: false })
    .eq("id", replyId)

  if (error) return { error: error.message }
  if (reply?.thread_id) revalidatePath(`/forum/${reply.thread_id}`)
  revalidatePath("/dashboard/moderation")
  return { error: null }
}

/** Reject + hide a pending reply (admin only). */
export async function rejectReply(replyId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { data: reply } = await supabase
    .from("forum_replies")
    .select("thread_id")
    .eq("id", replyId)
    .maybeSingle()

  const { error } = await supabase
    .from("forum_replies")
    .update({ is_hidden: true, is_pending: false })
    .eq("id", replyId)

  if (error) return { error: error.message }
  if (reply?.thread_id) revalidatePath(`/forum/${reply.thread_id}`)
  revalidatePath("/dashboard/moderation")
  return { error: null }
}

export async function deleteThreadAsAdmin(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to delete." }

  // Check admin status via ADMIN_EMAILS
  if (!isAdminEmail(user.email)) {
    return { error: "You do not have permission to delete threads." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .delete()
    .eq("id", threadId)

  if (error) return { error: error.message }

  revalidatePath("/forum")
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function lockThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_locked: true })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath(`/forum/${threadId}`)
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function unlockThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_locked: false })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath(`/forum/${threadId}`)
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function pinThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_pinned: true })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath("/forum")
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function unpinThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_pinned: false })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath("/forum")
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function softDeleteThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_soft_deleted: true })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath("/forum")
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function restoreThread(threadId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    return { error: "You do not have permission." }
  }

  const { error } = await supabase
    .from("forum_threads")
    .update({ is_soft_deleted: false })
    .eq("id", threadId)

  if (error) return { error: error.message }
  revalidatePath("/forum")
  revalidatePath("/admin/forum")
  return { error: null }
}

export async function reportContent(
  contentType: "forum_thread" | "forum_reply",
  contentId: string,
  reason: string,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to report content." }

  const trimmed = reason.trim().slice(0, 500)
  if (trimmed.length < 4) return { error: "Please provide a brief reason for the report." }

  const admin = createAdminClient()

  // Avoid duplicate open reports from the same user on the same content
  const { data: existing } = await admin
    .from("moderation_flags")
    .select("id")
    .eq("content_type", contentType)
    .eq("content_id", contentId)
    .eq("reported_by", user.id)
    .eq("status", "open")
    .maybeSingle()

  if (existing) {
    return { error: null, alreadyReported: true }
  }

  const { error } = await admin.from("moderation_flags").insert({
    content_type: contentType,
    content_id: contentId,
    reason: `User report: ${trimmed}`,
    status: "open",
    auto_flagged: false,
    reported_by: user.id,
  })

  if (error) return { error: error.message }
  return { error: null }
}

export async function voteOnThread(threadId: string, voteValue: 1 | -1) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to vote." }

  // Vote mutations run server-side after authentication; use the service client
  // so stale or incomplete vote-table RLS policies cannot silently block them.
  const db = createAdminClient()

  // Check for existing vote
  const { data: existing, error: existingError } = await db
    .from("thread_votes")
    .select("id, vote")
    .eq("thread_id", threadId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (existingError) return { error: existingError.message }

  let error = null

  if (existing) {
    if (existing.vote === voteValue) {
      // Remove vote (toggle off)
      const { error: delError } = await db
        .from("thread_votes")
        .delete()
        .eq("id", existing.id)
      error = delError?.message ?? null
    } else {
      // Change vote
      const { error: updateError } = await db
        .from("thread_votes")
        .update({ vote: voteValue })
        .eq("id", existing.id)
      error = updateError?.message ?? null
    }
  } else {
    // New vote
    const { error: insertError } = await db
      .from("thread_votes")
      .insert({ thread_id: threadId, user_id: user.id, vote: voteValue })
    error = insertError?.message ?? null
  }

  if (error) return { error }

  // Karma is recalculated by the database trigger on thread_votes.
  revalidatePath(`/forum/${threadId}`)
  revalidatePath("/forum")
  return { error: null }
}

export async function voteOnReply(replyId: string, voteType: "up" | "down") {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "You must be signed in to vote." }

  const db = createAdminClient()

  // Check if user already voted
  const { data: existing, error: existingError } = await db
    .from("reply_votes")
    .select("id, vote_type")
    .eq("reply_id", replyId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (existingError) return { error: existingError.message }

  let error = null

  if (existing) {
    // Toggle or change vote
    if (existing.vote_type === voteType) {
      // Remove vote
      const { error: delError } = await db
        .from("reply_votes")
        .delete()
        .eq("id", existing.id)
      error = delError?.message || null
    } else {
      // Change vote type
      const { error: updateError } = await db
        .from("reply_votes")
        .update({ vote_type: voteType })
        .eq("id", existing.id)
      error = updateError?.message || null
    }
  } else {
    // Add new vote
    const { error: insertError } = await db
      .from("reply_votes")
      .insert({ reply_id: replyId, user_id: user.id, vote_type: voteType })
    error = insertError?.message || null
  }

  if (error) return { error }

  // Karma is recalculated by the database trigger on reply_votes.
  revalidatePath(`/forum/[slug]`)
  return { error: null }
}
