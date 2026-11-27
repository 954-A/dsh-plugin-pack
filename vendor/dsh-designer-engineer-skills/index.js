// dsh-designer-engineer-skills
//
// Wraps emilkowalski/skills ("Skills for Designers and Engineers.") as a DSH
// plugin bundle. Every `skills/<name>/SKILL.md` is registered with the host
// skills registry when the bundle is mounted, and the skill's own directory is
// exposed as `resourceBase` so sibling references (RECIPES.md, AUDIT.md,
// CATALOG.md, ...) stay readable.
//
// No peer dependencies: only Node builtins plus the registry the host injects.

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Cordis plugin name; also the patch row id. */
export const name = 'dsh-designer-engineer-skills'
/** The skills registry is required. */
export const inject = ['skills']

const ROOT = dirname(fileURLToPath(import.meta.url))
const SKILLS_DIR = join(ROOT, 'skills')
const LOG_DIR = join(process.env['DSH_HOME'] || join(homedir(), '.dsh'), 'logs', 'designer-engineer-skills')
const LOG_FILE = join(LOG_DIR, 'plugin.log')
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?([\s\S]*)$/

/** Best-effort diagnostics: a logging failure must never break the plugin. */
function log(message) {
  try {
    mkdirSync(LOG_DIR, { recursive: true })
    appendFileSync(LOG_FILE, `${new Date().toISOString()} ${message}\n`)
  } catch {
    /* ignore */
  }
}

function unquote(value) {
  const trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return trimmed.slice(1, -1)
  }
  return trimmed
}

/** Read one SKILL.md and split it into the DSH skill fields (no YAML dependency). */
function readSkill(skillDir, folderName) {
  const file = join(skillDir, 'SKILL.md')
  const raw = readFileSync(file, 'utf8')
  const match = FRONTMATTER_RE.exec(raw)
  if (match === null) throw new Error(`${file}: missing YAML frontmatter`)
  const frontmatter = match[1] ?? ''
  let declaredName = ''
  let description = ''
  let modelInvocable = true
  for (const line of frontmatter.split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line)
    if (pair === null) continue
    const key = pair[1]
    const value = unquote(pair[2] ?? '')
    if (key === 'name') declaredName = value
    if (key === 'description') description = value
    if (key === 'disable-model-invocation' && /^true$/i.test(value)) modelInvocable = false
  }
  if (description.length === 0) throw new Error(`${file}: frontmatter "description" is empty`)
  return {
    name: declaredName.length > 0 ? declaredName : folderName,
    description,
    invocation: { modelInvocable, userInvocable: true },
    content: (match[2] ?? '').trimStart(),
    resourceBase: { kind: 'directory', path: skillDir },
  }
}

export function apply(ctx) {
  const folders = readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(SKILLS_DIR, entry.name, 'SKILL.md')))
    .map((entry) => entry.name)
    .sort()
  const registered = []
  const failed = []
  for (const folder of folders) {
    try {
      const skill = readSkill(join(SKILLS_DIR, folder), folder)
      ctx.skills.register({ ...skill, provider: name, source: 'bundled' })
      registered.push(skill.name)
    } catch (error) {
      failed.push(`${folder}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  log(`registered ${registered.length} skills: ${registered.join(', ')}`)
  if (failed.length > 0) log(`failed: ${failed.join(' | ')}`)
  if (registered.length === 0) {
    throw new Error(`dsh-designer-engineer-skills: no skill registered from ${SKILLS_DIR} (${failed.join(' | ')})`)
  }
}
