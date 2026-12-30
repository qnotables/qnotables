import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const analysis = 'https://raw.githubusercontent.com/kevinnbass/usaid-files-analysis/b118d010f74eec60e6f397099324bbb676b0b4dc/'
const data = 'https://raw.githubusercontent.com/kevinnbass/usaid-files-data/4ff51c3ec4a80bb3b843967123325e883c994ea4/'
const manifestHash = '0fe6eb4cb5636edc96110a558042629786e8af9e62b9188b471cd030d9ebb0d2'
const sqliteHash = '4d2ed40a8c3f149838761dcf08932ca8871b07ef1a2aff4637ca52f14281c36d'
const release = 'data-v1.2'
const cache = join(process.cwd(), '.usaid-cache')
const target = join(cache, `${release}.sqlite`)
const stamp = join(cache, `${release}.stamp`)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const revision = hash(await readFile(new URL(import.meta.url)))

async function download(base, name) {
  const response = await fetch(base + name, { redirect: 'error', signal: AbortSignal.timeout(45000) })
  if (!response.ok) throw new Error(`USAID upstream: ${name} returned ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

export function redactContact(value) {
  if (value == null) return value
  const separator = '[\\s\\u200b\\u200c\\u200d]*'
  const email = new RegExp(`(?:mailto:${separator})?[\\p{L}\\p{N}._%+’'-]+${separator}(?:@|\\[at\\]|\\(at\\))${separator}[\\p{L}\\p{N}-]+(?:${separator}(?:\\.|\\[dot\\]|\\(dot\\))${separator}[\\p{L}]{2,}[\\p{L}\\p{N}-]*)+`, 'giu')
  return value
    .replace(email, '[contact redacted]')
    .replace(/(?:\+\s*\d{1,4}[ .\t-]*)?\(\s*\+?\d{1,4}\s*\)[ .\t\n-]*(?:\d[ .\t\n-]*){5,12}\d(?:\s*(?:ext\.?|x)\s*\d{1,6})?/giu, '[contact redacted]')
    .replace(/(?<![\p{L}\p{N}])(?:\+\s*)?\d(?:[ .\t\n()\u00a0\u200b-]*\d){6,14}(?:\s*(?:ext\.?|x)\s*\d{1,6})?(?![\p{L}\p{N}])/giu, (match) => {
      if (/^\d{4}[-.]\d{2}[-.]\d{2}$|^\d{1,2}[-.]\d{1,2}[-.]\d{4}$/.test(match)) return match
      return '[contact redacted]'
    })
    .replace(/(^|[\r\n])([^\r\n]{0,12}\b(?:home|personal|mailing|postal|street)\s+address\s*:)\s*[^\r\n]+/gim, '$1$2 [contact redacted]')
}

async function prepare() {
  try {
    const [cached, expected] = await Promise.all([readFile(target), readFile(stamp, 'utf8')])
    if (expected === `${revision} ${hash(cached)}`) return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const [pin, manifest, source] = await Promise.all([
    download(analysis, 'DATA_PIN.txt'), download(data, 'MANIFEST.sha256'), download(data, 'usaid_files.sqlite'),
  ])
  if (!pin.toString().includes(`data part: ${release}\n`) || !pin.toString().includes(`sha256 of its MANIFEST.sha256: ${manifestHash}\n`) || hash(manifest) !== manifestHash) {
    throw new Error('USAID upstream release pin or manifest did not verify')
  }
  if (!manifest.toString().split('\n').some((entry) => entry.trim() === `${sqliteHash}  usaid_files.sqlite`) || hash(source) !== sqliteHash) {
    throw new Error('USAID upstream SQLite did not match the pinned manifest')
  }
  await mkdir(cache, { recursive: true })
  const temp = await mkdtemp(join(cache, 'prepare-'))
  try {
    const file = join(temp, 'source.sqlite')
    await writeFile(file, source, { mode: 0o600 })
    const db = new DatabaseSync(file)
    try {
      db.function('redact_contact', redactContact)
      db.exec(`
        PRAGMA secure_delete=ON;
        BEGIN;
        UPDATE documents SET title_on_usaid_gov=redact_contact(title_on_usaid_gov), what_the_document_is=redact_contact(what_the_document_is);
        UPDATE rows SET what=redact_contact(what), quote=redact_contact(quote), quote2=redact_contact(quote2),
          counterpart=redact_contact(counterpart), usaid_unit=redact_contact(usaid_unit), country=redact_contact(country);
        UPDATE pages SET text=redact_contact(text);
        INSERT INTO rows_fts(rows_fts) VALUES ('rebuild');
        INSERT INTO pages_fts(pages_fts) VALUES ('rebuild');
        COMMIT;
        VACUUM;
      `)
      if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('USAID SQLite integrity check failed')
    } finally {
      db.close()
    }
    const tempStamp = join(temp, 'stamp')
    await writeFile(tempStamp, `${revision} ${hash(await readFile(file))}`)
    await rename(file, target)
    await rename(tempStamp, stamp)
    console.log('Prepared USAID data-v1.2: verified source and rebuilt redacted FTS indexes.')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) await prepare()
