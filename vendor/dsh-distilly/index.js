// dsh-distilly — Distilly (titanwings/distilly, dot-skill branch) packaged as a
// DSH plugin bundle for DSH 0.2.1-rc.3.
//
// The upstream project ships a single agent skill (SKILL.md + prompts/ + tools/)
// that every host installs by copying the directory into its skills folder.
// Here the directory rides inside the plugin package and the skill is registered
// through ctx.skills.register(), so Distilly shows up in DSH's plugin list and in
// the skill catalog at the same time.
//
// Differences from a plain "copy into ~/.dsh/skills" install:
//   - the {distilly_skill_root} placeholder is substituted with the plugin's real
//     skill directory, because a plugin-provided skill has no host-side path for
//     the model to read;
//   - the bundled Python interpreter is named explicitly: python3 is a Microsoft
//     Store stub on this machine, so the scripts would not start;
//   - the generated-skill workflow (--host deepseek-harness) is left untouched.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Cordis plugin name; also the patch row id. */
export const name = 'dsh-distilly'
/** The skills registry is required. */
export const inject = ['skills']

const ROOT = dirname(fileURLToPath(import.meta.url))
const SKILL_DIR = join(ROOT, 'skill')
const SKILL_FILE = join(SKILL_DIR, 'SKILL.md')
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?([\s\S]*)$/
const PLACEHOLDER = '{distilly_skill_root}'

const DESCRIPTION =
  'Distill a colleague, relationship or celebrity (or yourself) from real source material into a reusable Person Profile skill; also runs the first-run owner profiling setup ("get to know me"). Flows: owner setup, create, evolve, manage.'
const WHEN_TO_USE =
  '当用户说 /distilly、帮我蒸馏某个人/某位同事/某个名人、创建一个角色技能、设置我的画像、我有新素材要追加、这个角色不像他会这么说 时使用。'

/**
 * Locate the Python that ships with this DSH runtime.
 * The host process is not necessarily the runtime node binary (the desktop shell
 * starts the host differently), so look next to process.execPath first and then
 * scan the downloaded runtime directory.
 */
function detectPython() {
  const candidates = []
  try {
    const deps = dirname(dirname(dirname(process.execPath)))
    candidates.push(join(deps, 'python', 'python.exe'), join(deps, 'python', 'bin', 'python3'))
  } catch {
    /* ignore */
  }
  const roots = []
  if (process.env['DSH_HOME']) roots.push(join(process.env['DSH_HOME'], 'dsh-runtimes'))
  roots.push(join(homedir(), '.dsh', 'dsh-runtimes'))
  for (const root of roots) {
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        candidates.push(join(root, entry.name, 'dependencies', 'python', 'python.exe'))
        candidates.push(join(root, entry.name, 'dependencies', 'python', 'bin', 'python3'))
      }
    } catch {
      /* ignore */
    }
  }
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  return 'python'
}

function toPosix(p) {
  return p.replaceAll('\\', '/')
}

/** Read SKILL.md, drop the YAML frontmatter and pin the skill root. */
function readSkill(root) {
  const raw = readFileSync(SKILL_FILE, 'utf8')
  const match = FRONTMATTER_RE.exec(raw)
  if (match === null) throw new Error(SKILL_FILE + ': missing YAML frontmatter')
  return match[2].replaceAll(PLACEHOLDER, root)
}

export function apply(ctx, config) {
  const root = toPosix(SKILL_DIR)
  const python = toPosix(config?.pythonPath ?? detectPython())
  const note = [
    '> **Installed as the DSH plugin dsh-distilly** — the skill files live in ' + root + '.',
    '> python3 on PATH is a Microsoft Store stub on this machine, so call the bundled interpreter explicitly:',
    '> "' + python + '" "' + root + '/tools/<script>.py" ...',
    '> (requests is already installed for it; the optional collectors need requirements-optional.txt.)',
    '> Generated skills are written to ./skills/<character>/<slug>/ in the current project; to make one a',
    '> globally discoverable DSH skill, run tools/install_generated_skill.py --host deepseek-harness.',
    '',
  ].join('\n')
  ctx.skills.register({
    name: 'distilly',
    description: DESCRIPTION,
    whenToUse: WHEN_TO_USE,
    invocation: { modelInvocable: true, userInvocable: true },
    provider: name,
    source: 'custom',
    content: note + '\n' + readSkill(root),
    resourceBase: { kind: 'directory', path: SKILL_DIR },
  })
}