/**
 * DSH PCB 元器件搜索工具插件。
 *
 * 注册 `pcb_parts_search` 工具:通过芯灵(eda.cn)queryPage 接口
 * 按关键词搜索 IC / 有源 / 无源电子元器件,用于 PCB 设计和 EDA 选型。
 * 默认只返回带 EDA 模型(原理图符号 / PCB 封装)的器件,保证可用于设计。
 *
 * 接入方式:在 cordis.yml 追加:
 *   - id: tool-pcb-parts-search
 *     name: '@deepseek-ai/dsh-tool-pcb-parts-search'
 *
 * 安全边界:仅向写死的白名单域名 www.eda.cn 发送 POST 请求(关键词搜索);
 * keyword 200 字符上限;pageSize 1-50 整数范围校验;haveEdaModel 0|1 枚举校验;
 * 返回只取 mpn / manufacturer_id / part_desc / datasheet 四个字段;
 * HTTP 状态码 + 业务 code(200000)双重校验;15s 网络超时兜底。
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { queryPageSearch, type QueryPagePart } from './queryPage.ts'

export const name = '@deepseek-ai/dsh-tool-pcb-parts-search'
export const inject = ['tools']

/** PCB 元器件搜索工具的参数形态(tool registry schema 先做一层校验)。 */
interface PcbPartsSearchArgs {
  keyword: unknown
  page_size?: unknown
  require_eda_model?: unknown
}

/** 给模型/用户看的返回项(字段名更语义化)。 */
interface PcbPartResult {
  mpn: string
  mfgid: string
  description: string
  datasheet: string
}

/**
 * 将 queryPage 返回的原始器件拍平成更易消费的形态。
 * PCB-PARTS-03:字段重命名(mfgid / description)并保证每项必填字段不缺失,
 * 缺失字段回退为空串而不是 undefined,避免下游 JSON 序列化漏字段。
 */
function toResult(part: QueryPagePart): PcbPartResult {
  return {
    mpn: part?.mpn ?? '',
    mfgid: part?.manufacturer_id ?? '',
    description: part?.part_desc ?? '',
    datasheet: part?.datasheet ?? '',
  }
}

/**
 * 执行搜索:入口处做独立的参数防御(不依赖 tool schema 的校验),
 * 然后调 queryPageSearch,最后 JSON 序列化返回。
 */
async function runSearch(args: PcbPartsSearchArgs): Promise<string> {
  const keyword = args.keyword
  // PCB-PARTS-04:独立参数校验(与 queryPageSearch 入口双重保险)
  if (typeof keyword !== 'string') throw new Error('pcb_parts_search: keyword must be a string')
  if (keyword.length === 0) throw new Error('pcb_parts_search: keyword cannot be empty')
  if (keyword.length > 200) throw new Error(`pcb_parts_search: keyword too long (${keyword.length} > 200)`)

  // page_size 默认 5;非安全整数回退默认
  let pageSize = 5
  if (typeof args.page_size === 'number' && Number.isInteger(args.page_size)) {
    pageSize = args.page_size
  }

  // require_eda_model 默认 true;非布尔回退默认
  const requireEda = typeof args.require_eda_model === 'boolean' ? args.require_eda_model : true
  const haveEdaModel: 0 | 1 = requireEda ? 1 : 0

  const parts = await queryPageSearch(keyword, { pageSize, haveEdaModel })
  const results = parts.map(toResult)
  return JSON.stringify(results, null, 2)
}

/**
 * 将搜索结果渲染成易读的文本块(给对话 UI 展示用)。
 * 格式:每条结果是 "1. MPN (mfgid) — 描述\n   datasheet: url"
 */
function renderResults(_args: PcbPartsSearchArgs, value: string): Array<{ type: 'text'; text: string }> {
  let parts: PcbPartResult[]
  try {
    parts = JSON.parse(value) as PcbPartResult[]
    if (!Array.isArray(parts)) parts = []
  } catch {
    parts = []
  }
  if (parts.length === 0) {
    return [{ type: 'text', text: 'No PCB parts matched the search criteria.' }]
  }
  const lines = parts.map((p, i) => {
    const idx = i + 1
    const head = `${idx}. ${p.mpn || '(no MPN)'}${p.mfgid ? ` (mfgid: ${p.mfgid})` : ''}`
    const desc = p.description ? ` — ${p.description}` : ''
    const ds = p.datasheet ? `\n   datasheet: ${p.datasheet.startsWith('//') ? `https:${p.datasheet}` : p.datasheet}` : ''
    return `${head}${desc}${ds}`
  })
  return [{ type: 'text', text: lines.join('\n') }]
}

export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'pcb_parts_search',
    description:
      'Search for electronic components / ICs / PCB parts from eda.cn by keyword. ' +
      'Returns candidate parts with MPN (model part number), manufacturer ID, description, ' +
      'and datasheet URL. By default only parts with available EDA models (schematic symbol / ' +
      'PCB footprint) are returned, so the results can be used directly in PCB design. ' +
      'Use this tool when the user asks for part selection, component lookup, finding ICs, ' +
      'resistors, capacitors, or any electronic parts suitable for PCB design.',
    parameters: {
      keyword: {
        type: 'string',
        required: true,
        description:
          'Search keyword for the part. Can be a partial MPN (e.g. "STM32F103"), a description ' +
          '("32-bit microcontroller 72MHz"), or a combined value ("0402 10k resistor"). ' +
          'Max 200 characters. Matching is fuzzy — related models may appear, review the MPN.',
      },
      page_size: {
        type: 'integer',
        description:
          'Maximum number of candidate parts to return. Range 1-50, default 5. ' +
          'Keep it small (5-10) for typical part selection; larger for broad comparison.',
      },
      require_eda_model: {
        type: 'boolean',
        description:
          'When true (default), only return parts that have an EDA model (schematic symbol + ' +
          'PCB footprint) available. Set to false only if you are doing research and do not ' +
          'need the part to be placeable on a PCB.',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (args, value) => renderResults(args as PcbPartsSearchArgs, value as string),
    },
    execute: args => runSearch(args as PcbPartsSearchArgs),
    timeoutMs: 15000,
  }))
}
