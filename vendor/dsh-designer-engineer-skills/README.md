# dsh-designer-engineer-skills

把 **emilkowalski/skills**（GitHub: <https://github.com/emilkowalski/skills>，description: *"Skills for Designers and Engineers."*，MIT）包装成 DSH 插件 bundle：挂载时把 `skills/<name>/SKILL.md` 逐个注册进 DSH 的技能注册表（`ctx.skills.register`），并把各自目录作为 `resourceBase`，因此同一目录下的参考文件（`RECIPES.md`、`AUDIT.md`、`CATALOG.md`、`PICKER.md`、`STANDARDS.md`…）依然可读。

## 安装方式（本机）

- 包目录：`C:\Users\Lenovo\.dsh\profiles\desktop\vendor\dsh-designer-engineer-skills`
- profile 依赖：`"dsh-designer-engineer-skills": "file:./vendor/dsh-designer-engineer-skills"`
- profile `dsh.profile.bundles` 末尾追加 `dsh-designer-engineer-skills`
- 安装/更新：在 profile 目录执行 `pnpm install --prefer-offline`，然后重启 DSH
  （或在插件市场里关→开一次触发热挂载）。

## 注册的 16 个技能

| 技能 | 用途 | 模型可自动调用 |
| --- | --- | --- |
| `animate` | 从零搭建动效：该不该动、目的、工具、属性、曲线与时长、中断、退场 | 是 |
| `animate-expo` | React Native / Expo：Reanimated、Gesture Handler、Expo Router、haptics | 是 |
| `animation-performance` | 帧预算、合成层属性、主线程、掉帧排查、`will-change` | 是 |
| `animation-vocabulary` | 反向查词：用模糊描述查出动效术语（Pop in、Rubber-banding…） | 是 |
| `apple-design` | Apple 式界面与流体物理动效：手势、弹簧、拖拽/滑动/Sheet、材质、排版 | 是 |
| `ask-sonner` | Sonner toast 库：安装、toast() 选型、promise/loading、样式、主题、定位 | 是 |
| `break-ui` | 用最坏数据（超长、断词、缺字段、极端数值、emoji）压测 UI 并给出修法 | 是 |
| `emil-design-eng` | Emil Kowalski 的 UI 打磨哲学：组件细节与"看不见的品质" | 是 |
| `find-animation-opportunities` | 只读扫描：找出"该动却没动"的地方，给出精确数值建议 | 是 |
| `improve-animations` | 只读审计整个代码库的动效，产出优先级清单与可交给其他 agent 的实施计划 | 是 |
| `mobile-native` | 让 Web 应用在手机上像原生：sticky hover、100vh、输入缩放、刘海、下拉刷新… | 是 |
| `pick-ui-library` | 从前端库清单里选型：数字输入、OTP、图表、命令菜单、虚拟列表、DnD、toast… | 否（仅显式调用） |
| `prototype` | 同时产出多个真正不同的 UI 版本，配可视选择器现场切换 | 否（仅显式调用） |
| `remove-animations` | 删掉不需要的动效（键盘操作、高频界面、功能性数据、纯装饰） | 是 |
| `review-animations` | 按高工艺标准审查动效代码，默认挑刺 | 否（仅显式调用） |
| `write-swift` | 现代 Swift：值类型建模、Swift 6 并发安全、协议与泛型、ARC、Swift Testing、宏 | 是 |

"仅显式调用"对应上游 frontmatter 的 `disable-model-invocation: true`，这里映射为
`invocation.modelInvocable: false`（用户仍可手动触发）。

## 目录结构

```
dsh-designer-engineer-skills/
├─ index.js            # 扫描 skills/*/SKILL.md 并注册（仅用 Node 内建模块，无 peer 依赖）
├─ cordis.patch.yml    # insert 一行，把插件挂进 loader 树
├─ package.json        # dsh.bundle.patch → ./cordis.patch.yml
├─ skills/             # 16 个上游技能原样拷贝（含各自参考文件）
├─ UPSTREAM-README.md  # 上游 README 原文
└─ LICENSE             # MIT（上游原样）
```

## 诊断日志

`%USERPROFILE%\.dsh\logs\designer-engineer-skills\plugin.log` 记录每次挂载注册了多少技能、
哪些技能失败（不会因为单个技能解析失败而拖垮其它技能）。
