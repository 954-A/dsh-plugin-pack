# DSH Plugin Pack — 一套开箱可用的 DeepSeek Harness 插件组合

把我在 DSH 桌面版里长期用的一套插件（31 个 bundle、28 个依赖）打包分享出来，含 13 个**已经改好兼容性**的本地插件包。

> 适用宿主：DeepSeek Harness **0.2.2-rc.5**（Node 24.21 / pnpm 11.28）。别的版本可能要先改 `engines`/`peerDependencies`，见文末「兼容性说明」。

---

## 快速开始

```powershell
git clone https://github.com/954-A/dsh-plugin-pack.git
cd dsh-plugin-pack
# 先让 DSH 至少启动过一次，确保 ~/.dsh/profiles/desktop 存在
./setup.ps1
# 然后重启 DSH 桌面版
```

没有 git、拿到的是 zip 的话：解压后**双击 setup.cmd** 即可（它会绕过 PowerShell 执行策略；直接双击 setup.ps1 在新系统上会被策略拦住）。

不想直接跑脚本，可以看脚本内容再跑：它只做四件事——复制 `vendor/`、改 profile 的 `package.json`、`pnpm install`、按 id 去重地追加 `cordis.patch.yml` 行。加 `-DryRun` 只看不写。

---

## 里面有什么

### 一、本地打包的插件（`vendor/`，13 个）

这些包在 npm 上没有，或者原作者版本与当前宿主不兼容、我改过才能跑。**直接用本仓库的版本即可，不要点插件市场里的「更新」**，否则兼容补丁会被覆盖。

| 包 | 作用 | 备注 |
|---|---|---|
| `dsh-obsidian-inbox` | Obsidian 收件箱：把对话结论整理入库，带公式/链接两级校验 | 自建零依赖版，提供 `obsidian_validate_vault` 工具 + `obsidian-inbox` 技能 |
| `dsh-last30days-cn` | 中文全网近 30 天舆情研究（微博/小红书/B站/知乎/抖音/公众号/百度/头条） | 上游是 Agent Skill，这里包成插件 |
| `dsh-designer-engineer-skills` | emilkowalski 的 16 个设计与动效技能（animate / apple-design / emil-design-eng / write-swift …） | 51k star 仓库的技能集 |
| `dsh-distilly` | 思维蒸馏：把某人/某段关系蒸馏成可复用人格档案 | |
| `dsh-context-doctor` | 上下文体检：审计注入的指令链/技能目录/工具 schema | 提供 `context_audit` 工具 + 🩺 面板 |
| `dsh-token-caveman` | 输出文风压缩（省 token，不丢信息） | 注册系统提示段 + 技能 |
| `dsh-memory-evolve` | 记忆系统：daily/project/key 三轨记忆 + 待办 + 技能管理 | 体积较大（12MB，含前端） |
| `dsh-super-injector` | 运行时插件注入器（`dev_*` 工具） | 已修「写死 profiles/web」的问题，会自动探测当前 profile |
| `argo-search` | Argo 搜索/证据核验（19 个工具，MCP over stdio） | 需本机 Python 3.9+ 与 PyYAML；启动路径已模板化 |
| `dsh-web-access` | 网页抓取：正文过薄时自动切本地 Edge 渲染 | 不接管官方 `ctx.web`，只加 `web_access_search`/`web_access_fetch` |
| `dsh-whale-widget` | 桌面鲸鱼挂件 | 6.9MB 素材 |
| `dsh-video-skin` | 视频皮肤/启动动画 | 12.9MB 素材 |
| `dsh-tool-pcb-parts-search` | 电子元器件选型（MPN / 厂商 / 封装 / 立创 datasheet） | 从 TS 源码编译，已去掉 peer 限制 |

### 二、npm 上现成的插件（`plugins.json` 里的 `npmBundles`，15 个）

`dshmarket`、`dsh-open-market`、`billion-context`、`dsh-plugin-save-token`、`@liustack/modsearch`、`@liustack/modlens`、`dsh-search-pull`、`dsh-context`、`dsh-vision-router`、`@kidli1412/dsh-session-cost`、`@vectorize-io/hindsight-coding-agents`、`@openviking/dsh-memory-plugin`、`@tt-a1i/archify-dsh`、`dsh-at-file-everything`、`dsh-plugin-wallpaper-engine`。

这些按版本号装，市场里有新版本可以正常更新。

### 三、`patches/profile.patch.yml`

把你可能想改的默认值一次性配好：搜索后端用 modsearch、市场索引加国内源、各 bundle 启用、网页抓取免开关等。安装脚本按 **id 去重**追加，绝不重复插行（重复 id 会让加载器起不来）。

---

## 这套组合的几个设计取舍

1. **搜索与抓取分家**：`modsearch` 只接搜索后端（`searchProvider: modsearch`），`fetchProvider` 保持 `http`。要抓 JS 渲染页，用 `web_access_fetch`（薄正文自动切 Edge）或 `read_page`，不要让 `fetchProvider` 强绑浏览器，否则静态页也会变慢。
2. **省 token 插件只改「真省」的那两个**：`save-token` 压工具输出、`billion-context` 压历史范围；`token-caveman` 只管文风，`context-doctor`/`session-cost` 只做展示，都不改上下文。
3. **注入器改成自动识别 profile**：官方版写死 `profiles/web`，在 desktop profile 下注入的插件宿主找不到；本仓库版本扫描 `bundles`/`dependencies` 打分选活跃 profile。
4. **不接管官方 `ctx.web`**：多个 always-available 的 web provider 会让 `web_search`/`web_fetch` 变 ambiguous。

---

## 兼容性说明（移植到别的宿主版本时）

| 症状 | 原因 | 改法 |
|---|---|---|
| 市场报 `bundle package.json is unreadable` | 包里的 `package.json` 带 UTF-8 BOM | 用 node/编辑器去掉 BOM |
| `ERR_PNPM_IGNORED_BUILDS` 且 `pnpm install` exit=1 | `pnpm-workspace.yaml` 的 `allowBuilds` 里是占位文本 | 改成 `true` |
| 插件装好后技能/工具都不出现 | `peerDependencies` 版本闸门把插件判为不兼容 | 删掉 `peerDependencies`，或放宽到宿主版本 |
| 市场拒绝安装 | `engines.dsh` 写死精确版本（如 `0.2.2-rc.1`） | 改成 `>=0.2.2-rc.1 <0.3.0` |
| `patch 含配置/表达式，热挂载仅支持纯 insert` | 带 `config:` 的行只能重启生效 | 重启 DSH，别指望热重载 |

更细的踩坑记录在各包自己的 README 里（`vendor/<包名>/README*`）。

---

## 已知需要你补自己配置的部分

- `argo-search`：需要 Python 3.9+ 和 PyYAML（`pip install pyyaml`）。脚本会用 DSH 自带 Python，找不到就退回 PATH。
- `@vectorize-io/hindsight-coding-agents`：要自己的 API key，未配时工具会 401。
- `dsh-plugin-wallpaper-engine`：需要本机装了 Wallpaper Engine 才有壁纸素材，否则只能当液态玻璃主题用。
- Kimi / Ollama 之类的自定义 provider 不在本仓库里——那属于个人账号配置，不适合分享。

---

## 许可证

`vendor/` 里每个包保留其原始许可证与作者信息，请遵循各自协议（多为 MIT；`dsh-distilly` MIT、`argo-search` Apache-2.0、`dsh-context-doctor` BSD-3-Clause）。本仓库的装配脚本与说明文档为 MIT。
