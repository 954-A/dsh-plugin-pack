import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-last30days-cn'
export const inject = ['skills']

/** Skill assets (SKILL.md + scripts/) ship inside the package, so the plugin is the single source of truth. */
const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), 'skill')

const FM = /^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/

/** Strip the YAML frontmatter: DSH renders `content` as the instruction body. */
function readContent() {
  const raw = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  const match = FM.exec(raw)
  return match ? raw.slice(match[0].length) : raw
}

export function apply(ctx) {
  ctx.skills.register({
    name: 'last30days-cn',
    description:
      'Research what Chinese internet users actually said in the last 30 days across Weibo, Xiaohongshu (RED), '
      + 'Bilibili, Zhihu, Douyin, WeChat public accounts, Baidu and Toutiao: engagement-weighted ranking, '
      + 'cross-platform clustering, cited Markdown/JSON/HTML reports. Also shows today\'s cross-platform hot-search '
      + 'board (全网热榜, --hot) and can add Hacker News / GitHub / Reddit or an installed upstream last30days for '
      + 'X/YouTube/TikTok.',
    content: readContent(),
    resourceBase: { kind: 'directory', path: SKILL_DIR },
    metadata: { source: 'Jesseovo/last30days-skill-cn', license: 'MIT' },
  })
}
