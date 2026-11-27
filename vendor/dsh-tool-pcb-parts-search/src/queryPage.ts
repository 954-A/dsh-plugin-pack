// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 芯灵(eda.cn)queryPage 搜索接口 —— 请求客户端
//
// 【谁在用】唯一调用方是 index.ts 的 pcb_parts_search:按关键词搜 IC/电子器件
// 做 PCB 选型,默认只取有 EDA 模型的(haveEdaModel=1,保证搜到的器件能用于原理图/PCB)。
//
// 【只支持关键词搜索,不支持精确查单条】queryPage 的 desc 字段是模糊关键词匹配,不是 mpn 精确查询;
// 传入 mpn 当关键词能搜到候选列表,但列表里可能混入型号相近的其他器件、顺序也不保证"精确匹配排最前"。
// 需要精确定位到某一条时,必须由调用方自己在返回结果里按 mpn(建议大小写不敏感)+ manufacturer_id
// 做二次过滤——这里不代劳,因为不同调用方的匹配容忍度可能不同。
//
// 【响应校验的坑】和 task.eda.cn 那两个接口不同,这里 HTTP 200 不代表业务成功:必须再检查
// 业务层的 code 字段是否等于 200000,否则要么是参数错误要么是服务端异常,得当错误抛出而不是
// 当成"查无结果"静默返回空数组。
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const SEARCH_URL = "https://www.eda.cn/api/chiplet/products/queryPage";

// ━━━ 类型定义 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/** 命中的一条器件记录(只取了调用方实际会用到的字段,接口原始返回字段更多)。 */
export interface QueryPagePart {
  mpn: string; // 型号
  manufacturer_id: string; // 制造商 ID,与 mpn 联合才能唯一定位一颗器件
  part_desc: string; // 器件描述(选型时给模型参考用)
  datasheet: string; // 原始 PDF 数据手册地址,可能是协议相对 URL(取用前需 normalizeUrl)
}

/** 接口原始响应结构;真正的器件数据嵌在 result[].queryPartVO.part 里。 */
interface QueryPageResponse {
  code: number; // 业务状态码,200000 才算成功
  message: string;
  result: { queryPartVO: { part: QueryPagePart } }[];
}

export interface QueryPageOptions {
  pageSize: number; // 最多返回多少条候选
  haveEdaModel: 0 | 1; // 1=只要有 EDA 模型的(选型用,保证能生成原理图符号/PCB封装);0=不限
}

// ━━━ 请求入口 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/**
 * 按关键词调 queryPage 搜索接口,返回命中的器件列表。
 *
 * 入参:
 * - keyword: 搜索关键词(填 mpn 可搜到该型号相关候选,但不是精确查询,见文件头说明)
 * - options.pageSize: 最多返回条数 (1-50)
 * - options.haveEdaModel: 1=只要有 EDA 模型的候选,0=不限
 *
 * 出参:QueryPagePart[] —— 命中的器件列表,按接口原始顺序返回(不保证精确匹配排最前);
 * 需要精确定位单条时,调用方需自行按 mpn + manufacturer_id 过滤。
 *
 * 例子:
 * ```
 * await queryPageSearch("STM32F103C8T6", { pageSize: 5, haveEdaModel: 1 });
 * // => [
 * //   {
 * //     mpn: "STM32F103C8T6",
 * //     manufacturer_id: "8598",
 * //     part_desc: "ARM Cortex-M3 32位微控制器 72MHz 64KB Flash LQFP-48",
 * //     datasheet: "//file.eda.cn/web2/M00/1B/31/pYYBAGGCZMuAXwY2AAV0cV9Yibc636.pdf",
 * //   },
 * //   // ...最多 pageSize 条,可能混入型号相近的其他候选
 * // ]
 * ```
 */
export async function queryPageSearch(keyword: string, { pageSize, haveEdaModel }: QueryPageOptions): Promise<QueryPagePart[]> {
  // PCB-PARTS-01:入口参数独立校验,不依赖上游 schema
  if (typeof keyword !== 'string') throw new Error('pcb-parts-search: keyword must be a string');
  if (keyword.length === 0) throw new Error('pcb-parts-search: keyword cannot be empty');
  if (keyword.length > 200) throw new Error(`pcb-parts-search: keyword too long (${keyword.length} > 200)`);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    throw new Error('pcb-parts-search: pageSize must be an integer between 1 and 50');
  }
  if (haveEdaModel !== 0 && haveEdaModel !== 1) {
    throw new Error('pcb-parts-search: haveEdaModel must be 0 or 1');
  }

  const res = await fetch(SEARCH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      desc: keyword,
      pageNum: 1,
      pageSize,
      data: [],
      haveEdaModel,
      have3dModel: 0,
      haveSimModel: 0,
      haveSupplierModel: 0,
    }),
  });
  if (!res.ok) throw new Error(`pcb-parts-search: HTTP ${res.status}`);

  const json = (await res.json()) as QueryPageResponse;
  // HTTP 200 不代表业务成功,必须再校验 code——这一层没有"未命中也 200"的坑,code 异常就是真异常。
  if (json.code !== 200000) throw new Error(`pcb-parts-search: 接口返回异常: ${json.code} ${json.message}`);

  // 真正的器件数据嵌套在 result[].queryPartVO.part 里,这里拍平成调用方直接可用的数组。
  // PCB-PARTS-02:防御性校验返回结构,避免下游 map 时 undefined 报错
  const list = Array.isArray(json.result) ? json.result : [];
  return list
    .filter((item) => item?.queryPartVO?.part != null)
    .map(({ queryPartVO: { part } }) => part);
}
