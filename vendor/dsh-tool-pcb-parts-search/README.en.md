# dsh-tool-pcb-parts-search

[中文](README.md)

DSH PCB parts search tool plugin — search ICs / active / passive electronic components by keyword for PCB design and EDA part selection. Queries the eda.cn (芯灵) queryPage API; by default only returns parts with EDA models (schematic symbol / PCB footprint) so results are directly usable in design.

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Motivation

When an agent does PCB design, schematic drawing, or BOM selection, it needs to look up electronic components by model number or description. The existing path is to spawn a `bash` process and have the model write a `curl` script to hit a search engine:

1. **Spawning a process every call** — especially expensive on Windows, and model-written HTTP requests are error-prone
2. **Unstructured results** — the model extracts MPN, description, and datasheet URLs from raw HTML; missing fields and messy formats are the norm
3. **No designability guarantee** — found parts may lack EDA models (schematic symbol / PCB footprint), and only after placing them in the design does the user discover they can't be laid out

This plugin wraps the eda.cn queryPage search API into a single function call that returns structured JSON (mpn / manufacturer / description / datasheet) in milliseconds, filtering by default to parts with EDA models so results are directly usable in PCB design.

## Security Model

- **Allowlisted domain**: sends POST only to the hardcoded `https://www.eda.cn/api/chiplet/products/queryPage`; user-supplied URLs are never accepted
- **Double parameter validation**: the tool entry (`runSearch`) and the API client (`queryPageSearch`) each validate independently, not relying on upstream schema
  - `keyword`: non-empty string, ≤200 chars
  - `page_size`: integer 1–50
  - `require_eda_model`: boolean
- **HTTP status + business code double-check**: HTTP 200 does not mean business success; the response body `code` must equal `200000` (an eda.cn API pitfall — see the [queryPage.ts](src/queryPage.ts) file header comment)
- **Defensive structural unwrapping**: null-filtered `result[].queryPartVO.part` to avoid `undefined` errors in downstream `map`
- **Field allowlist**: returns only `mpn` / `manufacturer_id` / `part_desc` / `datasheet`; other fields from the raw response are not passed through
- **Timeout floor**: `timeoutMs: 15000` (network request, higher than pure-compute tools' 1000ms)
- Tool parameters are recorded in session logs — do not pass sensitive data

## Architecture

```
┌──────────────────────────────────────┐
│            DSH Agent                  │
│  tool call: pcb_parts_search { ... }  │
└──────────────┬───────────────────────┘
               │ ctx.tools.register()
┌──────────────▼───────────────────────┐
│         src/index.ts                  │
│         Cordis plugin entry           │
│  runSearch() → queryPageSearch()      │
│  renderResults() → text block         │
└──────────────┬───────────────────────┘
               │
┌──────────────▼───────────────────────┐
│         src/queryPage.ts              │
│  fetch(SEARCH_URL, POST)              │
│  HTTP check → code check → flatten    │
└──────────────────────────────────────┘
```

- `src/index.ts`: Cordis plugin entry (`name`/`inject`/`apply`); registers the `pcb_parts_search` tool; includes parameter defense, result mapping, and text rendering
- `src/queryPage.ts`: `queryPageSearch(keyword, options): Promise<QueryPagePart[]>` — calls the eda.cn API, validates HTTP + business code, flattens the nested structure
- `src/invariant.ts`: invariant companion plugin (no runtime invariant; behavior covered by tests)

## Tool Declaration

Registers the `pcb_parts_search` tool (`@deepseek-ai/dsh-tool-pcb-parts-search`, row id `tool-pcb-parts-search`); outputs a JSON text string.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `keyword` | string | ✅ | Search keyword: MPN (e.g. `"STM32F103C8T6"`), description (e.g. `"32-bit microcontroller 72MHz"`), or combined (e.g. `"0402 10k resistor"`). ≤200 chars. Fuzzy matching — related models may appear |
| `page_size` | integer | | Max results to return, range 1–50, default 5. Use 5–10 for selection; larger for broad comparison |
| `require_eda_model` | boolean | | Whether to only return parts with an EDA model (schematic symbol + PCB footprint), default `true`. Set `false` for research-only lookups |

## Return Format

JSON array, each item:

```json
[
  {
    "mpn": "STM32F103C8T6",
    "mfgid": "8598",
    "description": "ARM Cortex-M3 32-bit MCU 72MHz 64KB Flash LQFP-48",
    "datasheet": "//file.eda.cn/web2/M00/1B/31/pYYBAGGCZMuAXwY2AAV0cV9Yibc636.pdf"
  }
]
```

Rendered output (for conversation UI):

```
1. STM32F103C8T6 (mfgid: 8598) — ARM Cortex-M3 32-bit MCU 72MHz 64KB Flash LQFP-48
   datasheet: https://file.eda.cn/web2/M00/1B/31/pYYBAGGCZMuAXwY2AAV0cV9Yibc636.pdf
```

> The `datasheet` field may be a protocol-relative URL (starting with `//`); rendering auto-prepends `https:`.

## Examples

```
pcb_parts_search { keyword: "STM32F103C8T6" }
  → [{ "mpn": "STM32F103C8T6", "mfgid": "8598", "description": "...", "datasheet": "..." }]

pcb_parts_search { keyword: "0402 10k resistor", page_size: 10 }
  → [{ "mpn": "RK73H1JTTD1003F", "mfgid": "8598", "description": "0402 10kΩ ±1% SMD resistor", "datasheet": "..." }, ...]

pcb_parts_search { keyword: "LM358", require_eda_model: false }
  → [{ "mpn": "LM358", "mfgid": "...", "description": "Dual op-amp", "datasheet": "..." }, ...]
```

## Edge Cases

| Situation | Handling |
|---|---|
| Empty keyword | Error: `pcb_parts_search: keyword cannot be empty` |
| Keyword >200 chars | Error: `pcb_parts_search: keyword too long (N > 200)` |
| `page_size` non-integer or out of 1–50 | Error: `pcb-parts-search: pageSize must be an integer between 1 and 50` |
| `page_size` not a number | Falls back to default 5 |
| `require_eda_model` not boolean | Falls back to default `true` |
| HTTP non-200 | Error: `pcb-parts-search: HTTP <status>` |
| Business `code !== 200000` | Error: `pcb-parts-search: 接口返回异常: <code> <message>` |
| Empty `result` array | Returns empty array `[]`; render outputs `No PCB parts matched the search criteria.` |
| `result[].queryPartVO.part` is null | Filtered out, no error |
| Missing part fields | Falls back to empty string `""`, no `undefined` |
| Datasheet is protocol-relative URL | `https:` prepended in render; JSON output preserves the original value |
| Network timeout | Tool times out after 15s; handled by DSH timeout mechanism |

## Keyword Search vs Exact Query

The queryPage `desc` field is **fuzzy keyword matching**, not an exact MPN query. Passing an MPN as the keyword returns a candidate list, but the list may include models with similar part numbers, and the order is not guaranteed to put the exact match first. When you need to pinpoint a single part, the caller must filter the results by `mpn` (case-insensitive recommended) + `mfgid`.

## npm 0.1.0-rc.6 Compatibility

This plugin follows the DSH 0.1.0-rc.6 (npm) dependency line:

- **Types/runtime**: `@deepseek-ai/cordis: ^4.0.1` + `@deepseek-ai/dsh-tools: >=0.0.1-rc.1 <0.2.0` + `@deepseek-ai/dsh-invariants: >=0.0.1-rc.1 <0.2.0` (peer)
- **Standalone build**: `npm install` (devDependencies self-contained: typescript/vitest/@types/node) → `npm run typecheck` → `npm test` → `npm run build` → `npm pack`
- **Bundle declaration**: `package.json` `dsh.bundle.patch` (pointing to `cordis.patch.yml`) + `exports` map
- **Patch format**: `cordis.patch.yml` uses `- insert:` lists (DSH 0.1.0-rc.6 patch is id-targeted; bare `- id:` entries error with `entry not found`)
- **files**: published tarball includes `lib/`, `src/`, `cordis.patch.yml`

## Installation

### Profile Bundle (recommended)

```sh
# Interactive (web) profile
dsh plugin --profile web add <repo-or-tarball>
# One-shot (headless) profile — dsh run defaults to headless
dsh plugin --profile headless add <repo-or-tarball>
```

You can also `npm pack` first and install from the tarball:

```sh
cd dsh-pcb-parts-search
npm install && npm pack
dsh plugin --profile web add ./deepseek-ai-dsh-tool-pcb-parts-search-*.tgz
dsh plugin --profile headless add ./deepseek-ai-dsh-tool-pcb-parts-search-*.tgz
```

The `dsh.bundle.patch` in the package (pointing to `cordis.patch.yml`) automatically adds the plugin to the profile's layer stack (row id: `tool-pcb-parts-search`) after install. Missing peer dependencies (`@deepseek-ai/cordis`, `@deepseek-ai/dsh-tools`, `@deepseek-ai/dsh-invariants`) are provided by the profile's healed `profiles/node_modules` fallback.

> ⚠️ web and headless are **different profiles**: installing on web does not automatically cover headless; `dsh run` defaults to the headless profile. Use forward slashes on Windows paths (`C:/...`).

### Verify Installation

```sh
dsh --profile web --dump-config | grep tool-pcb-parts-search
```

### Runtime Verification

```sh
dsh run "Use the pcb_parts_search tool to search for STM32F103C8T6"
```

### Source Development Dependency Linking

This plugin's peer dependencies come from the DSH monorepo. For source development, link the dependencies:

```sh
# Windows (PowerShell)
New-Item -ItemType Junction -Path "node_modules\cordis" -Target "C:\code\deepseek-harness\vendor\cordis" -Force
New-Item -ItemType Junction -Path "node_modules\@deepseek-ai\dsh-tools" -Target "C:\code\deepseek-harness\packages\core\tools" -Force
New-Item -ItemType Junction -Path "node_modules\@deepseek-ai\dsh-invariants" -Target "C:\code\deepseek-harness\packages\runtime-diagnostics\invariants" -Force
```

## Usage

After installation, the agent automatically gains the `pcb_parts_search` tool:

```
pcb_parts_search { keyword: "STM32F103C8T6", page_size: 10 }  →  [{ "mpn": "...", ... }]
```

The tool name satisfies the DeepSeek function name constraint (≤64 chars, `[A-Za-z0-9_-]`). After registration it's available in Code Mode SDK (`await tools.pcb_parts_search(...)`); the canonical return value is a JSON text string.

## Known Limitations

1. **Keyword search only**: queryPage `desc` is fuzzy matching, not exact MPN query; callers must do their own secondary filtering when pinpointing a specific part
2. **Single data source**: queries only eda.cn; does not aggregate DigiKey / Mouser / LCSC or other component platforms
3. **Requires network access**: the tool sends an HTTPS request to `www.eda.cn`; unavailable offline
4. **Depends on third-party availability**: if the eda.cn service is down, the tool errors with no fallback
5. **Limited return fields**: only mpn / mfgid / description / datasheet; no stock, price, or package dimensions

## Testing

```bash
npm test
```

- `register.spec.ts`: registration contract (AUDIT-CROSS-02 style) — verifies the plugin exports `name`/`inject`/`apply`, tool registration name `pcb_parts_search`, parameter schema, render function, and timeout config

## License

MIT
