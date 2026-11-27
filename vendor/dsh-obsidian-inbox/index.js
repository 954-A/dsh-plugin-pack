// dsh-obsidian-inbox (compat build for DSH 0.2.1-rc.3)
//
// The published package (0.2.2) pins peerDependencies at ^0.1.1-rc.2, so the
// host refuses to mount it ("incompatible") on 0.2.1-rc.3. This build keeps the
// same behaviour with no peer dependencies and the current registry APIs:
//   - the obsidian-inbox skill is registered through `ctx.skills.register()`;
//   - `obsidian_validate_vault` is registered only when a tools service exists,
//     and any failure there is logged without taking the skill down.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { summarize, validateVault } from './lib/validate.js'

/** Cordis plugin name; also the patch row id. */
export const name = 'dsh-obsidian-inbox'
/** The skills registry is required; the tools registry is optional. */
export const inject = ['skills']

const ROOT = dirname(fileURLToPath(import.meta.url))
const SKILLS_DIR = join(ROOT, 'skills')
const SKILL_NAME = 'obsidian-inbox'
const SKILL_DIR = join(SKILLS_DIR, SKILL_NAME)
const SKILL_FILE = join(SKILL_DIR, 'SKILL.md')
const LOG_DIR = join(process.env['DSH_HOME'] || join(homedir(), '.dsh'), 'logs', 'obsidian-inbox')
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

/** Read SKILL.md and split it into the DSH skill fields (no YAML dependency). */
function readSkill() {
  const raw = readFileSync(SKILL_FILE, 'utf8')
  const match = FRONTMATTER_RE.exec(raw)
  if (match === null) throw new Error(`${SKILL_FILE}: missing YAML frontmatter`)
  const frontmatter = match[1] ?? ''
  let description = ''
  let whenToUse
  for (const line of frontmatter.split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line)
    if (pair === null) continue
    const key = pair[1]
    const value = unquote(pair[2] ?? '')
    if (key === 'description') description = value
    if (key === 'whenToUse' || key === 'when-to-use') whenToUse = value
  }
  if (description.length === 0) throw new Error(`${SKILL_FILE}: frontmatter "description" is empty`)
  return { description, whenToUse, body: (match[2] ?? '').trimStart() }
}

/** Register the model-facing validation tool when the tools service is present. */
async function registerTool(ctx, defaultVault) {
  const tools = typeof ctx.get === 'function' ? ctx.get('tools') : undefined
  if (tools === undefined || tools === null || typeof tools.register !== 'function') {
    log('tools service unavailable — obsidian_validate_vault not registered')
    return
  }
  const { defineTool } = await import('@deepseek-ai/dsh-tools')
  const tool = defineTool({
    name: 'obsidian_validate_vault',
    description:
      'Run the two-level deterministic validation over an Obsidian vault: formula syntax ($/$$, rejects \\(\\)/\\[\\]), .obsidian JSON parse, [[Wiki Link]] targets, and duplicate-note-name ambiguity. Returns ok/noteCount/problems. Use this to verify a vault (or a note you just edited) before claiming anything was ingested.',
    parameters: {
      vault: {
        type: 'string',
        description: 'Absolute path to the Obsidian vault to validate. Falls back to the plugin config defaultVault.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          noteCount: { type: 'number', required: true },
          problems: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
      render: (_args, value) => [{ type: 'text', text: summarize(value) }],
    },
    async execute(args) {
      const vault = (args !== undefined && args !== null && typeof args.vault === 'string' && args.vault.length > 0)
        ? args.vault
        : defaultVault
      if (vault.length === 0) {
        return { ok: false, noteCount: 0, problems: ['未配置 vault：请设置插件配置 defaultVault，或在调用时传入 vault 参数'] }
      }
      if (!existsSync(vault)) {
        return { ok: false, noteCount: 0, problems: [`vault 路径不存在：${vault}`] }
      }
      return validateVault(vault)
    },
  })
  try {
    tools.register(tool)
    log('registered model tool obsidian_validate_vault')
  } catch (error) {
    // A second instance of this plugin (e.g. host scope + agent scope, or a hot
    // reload that has not disposed the previous registration yet) keeps the
    // tool name; that is benign as long as one registration exists.
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('is already registered')) {
      log('obsidian_validate_vault already registered - keeping the existing one')
      return
    }
    throw error
  }
}

export async function apply(ctx, config) {
  const options = config !== null && typeof config === 'object' ? config : {}
  const defaultVault = typeof options.defaultVault === 'string' ? options.defaultVault : ''
  try {
    const skill = readSkill()
    ctx.skills.register({
      name: SKILL_NAME,
      description: skill.description,
      ...(skill.whenToUse !== undefined ? { whenToUse: skill.whenToUse } : {}),
      invocation: { modelInvocable: true, userInvocable: true },
      provider: name,
      source: 'bundled',
      content: skill.body,
      resourceBase: { kind: 'directory', path: SKILL_DIR },
    })
    log(`registered skill ${SKILL_NAME}`)
  } catch (error) {
    log(`skill registration failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
    throw error
  }
  try {
    await registerTool(ctx, defaultVault)
  } catch (error) {
    log(`tool registration failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
  }
}
