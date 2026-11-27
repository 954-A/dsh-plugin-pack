// dsh-token-caveman — compatibility wrapper.
//
// Upstream ships one skill and an empty entry file: it relies on the host
// collecting a bundle's `skills/` directory by itself, and a skill only changes
// behaviour when something actually loads it. This wrapper does both jobs:
//
//   1. registers the bundled skill through ctx.skills.register(), so it is
//      loadable from the skill catalog;
//   2. contributes an always-on system-prompt section to every agent, so the
//      caveman output discipline is in force on every reply — that is what
//      "layer ④" means for the token bill.
//
// Config (optional): `{ enabled: false }` removes the prompt section while
// leaving the skill in the catalog.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'token-caveman'
export const inject = ['skills', 'agents']

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_DIR = join(HERE, '..', 'skills', 'caveman')

const DESCRIPTION =
  "Terse prose — compress the agent's own output so every reply costs fewer tokens. " +
  'Caveman is a style discipline (short, direct, no throat-clearing), never substance loss: ' +
  'the content the task needs stays, the padding goes. Token-saving layer ④.'

const WHEN_TO_USE =
  'On every response, by default — it costs nothing and compounds across the session; ' +
  'specifically when a reply is long and the actual answer is short; when you catch yourself ' +
  'writing setup sentences ("Sure! Let me... " / "Here\'s what I found:") that add zero information.'

/** Condensed version of the skill, for the always-on prompt section. */
const PROMPT = [
  '<caveman-output>',
  'Compress your own prose. Style only — never the substance.',
  '- Answer first: the result, then at most one line of why. No greeting, no "Sure", no',
  '  "Here\'s what I found", no restating the question, no closing recap.',
  '- Fragments and lists over paragraphs. One line per item. No filler transitions.',
  '- Never compress code, commands, file paths, versions, numbers, or error strings.',
  '- Never drop a decision, caveat, warning, or a step the user asked for. If the user',
  '  asked for a report, walkthrough or notes, write it in full and trim only the padding.',
  '</caveman-output>',
].join('\n')

function stripFrontmatter(raw) {
  const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw)
  return match ? raw.slice(match[0].length) : raw
}

export function apply(ctx, config = {}) {
  const enabled = config.enabled !== false

  // 1. the skill, so `skill dsh-token-caveman` works and the catalog lists it.
  const accepted = ctx.skills.register({
    name: 'dsh-token-caveman',
    description: DESCRIPTION,
    whenToUse: WHEN_TO_USE,
    invocation: { modelInvocable: true, userInvocable: true },
    provider: name,
    source: 'custom',
    content: stripFrontmatter(readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')),
    resourceBase: { kind: 'directory', path: SKILL_DIR },
  })
  if (accepted === false) {
    ctx.logger?.warn?.('dsh-token-caveman: a skill with this name is already registered')
  }

  // 2. the always-on prompt section, mounted per agent.
  if (!enabled) return
  const agents = ctx.get?.('agents')
  const mounted = new Map()

  const install = (agent) => {
    if (agent === undefined || mounted.has(agent)) return
    const fiber = agent.ctx?.inject?.(['systemPrompt'], (scope) => {
      scope.systemPrompt.section({
        name: 'style:caveman-output',
        order: 900,
        text: () => PROMPT,
      })
    })
    if (fiber !== undefined) mounted.set(agent, fiber)
  }

  try {
    for (const agent of agents?.list?.() ?? []) install(agent)
  } catch (error) {
    ctx.logger?.warn?.('dsh-token-caveman: could not list agents — ' + (error?.message ?? error))
  }
  ctx.on?.('agent/created', (event) => install(event?.agent))
  ctx.on?.('agent/disposed', (event) => {
    const fiber = mounted.get(event?.agent)
    if (fiber === undefined) return
    mounted.delete(event.agent)
    void fiber.dispose?.()
  })
  ctx.effect?.(() => async () => {
    const fibers = [...mounted.values()]
    mounted.clear()
    await Promise.allSettled(fibers.map((fiber) => fiber.dispose?.()))
  }, 'dsh-token-caveman: prompt fibers')
}
