<#
  setup.ps1 — 把本仓库里的插件装配进一个 DSH profile。

  用法（PowerShell，不需要管理员）：
    ./setup.ps1                       # 装到默认 profile（desktop）
    ./setup.ps1 -Profile web          # 装到别的 profile
    ./setup.ps1 -DryRun               # 只打印将要做什么
    ./setup.ps1 -SkipInstall          # 跳过 pnpm install（手工装依赖时用）

  做的事：
    1. 复制 vendor/ 下 13 个本地插件包到 <DSH>\profiles\<profile>\vendor\
    2. 把依赖写进该 profile 的 package.json（本地包 file:，其余走 npm 版本号）
    3. 把 bundles 追加到 dsh.profile.bundles（顺序保持，已存在的跳过）
    4. 跑 pnpm install
    5. 把 patches/profile.patch.yml 的行合并进 cordis.patch.yml（按 id 去重）
    6. 改写 vendor 里含占位符的路径（@@NODE_EXE@@ / @@PROFILE_DIR@@）
#>
[CmdletBinding()]
param(
  [string]$Profile = 'desktop',
  [string]$DshHome = "$env:USERPROFILE\.dsh",
  [switch]$DryRun,
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProfileDir = Join-Path $DshHome "profiles\$Profile"
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Write-Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "    $msg" -ForegroundColor Yellow }

if (-not (Test-Path $ProfileDir)) {
  throw "profile 目录不存在: $ProfileDir (先用 DSH 桌面版打开一次，或 dsh web --profile $Profile)"
}
Write-Step "目标 profile: $ProfileDir"

# ---------- 0. 找 DSH 运行时（node / pnpm） ----------
Write-Step '定位 DSH 运行时'
$runtimesRoot = Join-Path $DshHome 'dsh-runtimes'
$node = $null; $pnpm = $null
if (Test-Path $runtimesRoot) {
  $rt = Get-ChildItem $runtimesRoot -Directory |
        Where-Object { Test-Path (Join-Path $_.FullName 'runtime.json') } |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($rt) {
    $nodeExe = Join-Path $rt.FullName 'dependencies\node\bin\node.exe'
    $pnpmJs  = Join-Path $rt.FullName 'dependencies\pnpm\bin\pnpm.cjs'
    if (Test-Path $nodeExe) { $node = $nodeExe }
    if (Test-Path $pnpmJs)  { $pnpm = $pnpmJs }
  }
}
if (-not $node) { $c = Get-Command node -ErrorAction SilentlyContinue; if ($c) { $node = $c.Source } }
Write-Ok "node: $node"
Write-Ok "pnpm: $pnpm"

# ---------- 1. 复制 vendor ----------
Write-Step '复制 vendor 插件包'
$srcVendor = Join-Path $RepoRoot 'vendor'
$dstVendor = Join-Path $ProfileDir 'vendor'
if (-not (Test-Path $srcVendor)) { throw "仓库缺少 vendor/ 目录" }
$pkgs = Get-ChildItem $srcVendor -Directory
Write-Ok "共 $($pkgs.Count) 个包 -> $dstVendor"
if (-not $DryRun) {
  foreach ($p in $pkgs) {
    $target = Join-Path $dstVendor $p.Name
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    Copy-Item $p.FullName $target -Recurse -Force
  }
  Write-Ok '已复制'
}

# ---------- 2. 改写占位符 ----------
Write-Step '改写 vendor 包里的路径占位符'
$fwd = { param($p) $p -replace '\\', '/' }
$nodeFwd = & $fwd $node
$profFwd = & $fwd $ProfileDir
$dshFwd  = & $fwd $DshHome
$patched = 0
if (-not $DryRun) {
  Get-ChildItem $dstVendor -Recurse -File -Include *.yml,*.yaml,*.js,*.json -ErrorAction SilentlyContinue | ForEach-Object {
    $t = Get-Content $_.FullName -Raw -Encoding UTF8
    if ($t.Contains('@@NODE_EXE@@') -or $t.Contains('@@PROFILE_DIR@@') -or $t.Contains('@@DSH_HOME@@')) {
      $t = $t.Replace('@@NODE_EXE@@', $nodeFwd).Replace('@@PROFILE_DIR@@', $profFwd).Replace('@@DSH_HOME@@', $dshFwd)
      [System.IO.File]::WriteAllText($_.FullName, $t, $Utf8)
      $patched++
    }
  }
}
Write-Ok "改写文件数: $patched"

# ---------- 3. package.json：依赖 + bundles ----------
Write-Step '登记依赖与 bundles'
$pkgPath = Join-Path $ProfileDir 'package.json'
$pkg = Get-Content $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $pkg.dependencies) { $pkg | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]@{}) -Force }
if (-not $pkg.dsh) { throw "package.json 缺少 dsh 字段，不是有效的 profile" }
if (-not $pkg.dsh.profile) { $pkg.dsh | Add-Member -NotePropertyName profile -NotePropertyValue ([pscustomobject]@{ bundles = @() }) -Force }
if (-not $pkg.dsh.profile.bundles) { $pkg.dsh.profile | Add-Member -NotePropertyName bundles -NotePropertyValue @() -Force }

$manifest = Get-Content (Join-Path $RepoRoot 'plugins.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$added = @()
foreach ($prop in $manifest.localBundles.PSObject.Properties) {
  $name = $prop.Name
  # vendor 目录名可能与包名不同（如 @castorice-mo/dsh-web-access -> vendor/dsh-web-access）
  $dirName = ([string]$prop.Value) -replace '^file:\.?/?vendor/', '' -replace '/$', ''
  if (-not (Test-Path (Join-Path $srcVendor $dirName))) { $dirName = $name }
  if (-not $pkg.dependencies.PSObject.Properties[$name]) {
    $pkg.dependencies | Add-Member -NotePropertyName $name -NotePropertyValue "file:./vendor/$dirName" -Force
    $added += $name
  }
}
foreach ($prop in $manifest.npmBundles.PSObject.Properties) {
  $name = $prop.Name; $ver = [string]$prop.Value
  if (-not $pkg.dependencies.PSObject.Properties[$name]) {
    $spec = if ($ver -match '^[\^~]?\d') { "$name@$ver" } else { $name }
    $pkg.dependencies | Add-Member -NotePropertyName $name -NotePropertyValue $ver -Force
    $added += "$name@$ver"
  }
}
Write-Ok "新增依赖 $($added.Count) 个"

$bundles = @($pkg.dsh.profile.bundles)
$missingBundles = @()
foreach ($b in $manifest.bundleOrder) {
  if ($bundles -notcontains $b) { $missingBundles += $b }
}
$bundles = $bundles + $missingBundles
$pkg.dsh.profile.bundles = $bundles
Write-Ok "新增 bundles $($missingBundles.Count) 个"

if (-not $DryRun) {
  Copy-Item $pkgPath "$pkgPath.bak-setup" -Force -ErrorAction SilentlyContinue
  [System.IO.File]::WriteAllText($pkgPath, ($pkg | ConvertTo-Json -Depth 20), $Utf8)
}

# ---------- 4. pnpm install ----------
if ($SkipInstall) {
  Write-Warn2 '按参数跳过 pnpm install'
} elseif ($DryRun) {
  Write-Warn2 'DryRun：跳过 pnpm install'
} elseif (-not $pnpm) {
  Write-Warn2 '没找到 pnpm.cjs，请手动在 profile 目录内执行 pnpm install'
} else {
  Write-Step 'pnpm install'
  Push-Location $ProfileDir
  try { & $node $pnpm install --prefer-offline } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) {
    Write-Warn2 "pnpm install 退出码 $LASTEXITCODE —— 依赖可能没装全，请在该 profile 目录手动重跑 pnpm install 看报错"
  } else {
    Write-Ok '依赖安装完成'
  }
}

# ---------- 5. 合并 patch 行 ----------
Write-Step '合并 cordis.patch.yml'
$patchPath = Join-Path $ProfileDir 'cordis.patch.yml'
$fragPath  = Join-Path $RepoRoot 'patches\profile.patch.yml'
if (-not (Test-Path $patchPath)) { throw "缺少 $patchPath" }
$existing = Get-Content $patchPath -Raw -Encoding UTF8
$frag = Get-Content $fragPath -Raw -Encoding UTF8

# 按顶层 "- id: xxx" 切块，只追加 id 不存在的块
$blocks = [regex]::Matches($frag, '(?ms)^- id: (?<id>[^\r\n]+)\r?\n(?<body>.*?)(?=^- id: |\z)')
$append = @()
foreach ($b in $blocks) {
  $id = $b.Groups['id'].Value.Trim()
  if ($existing -notmatch "(?m)^- id: $([regex]::Escape($id))\s*$") {
    $append += ($b.Value.TrimEnd() + "`n")
  }
}
Write-Ok "待追加 patch 行: $($append.Count)"
if ($append.Count -gt 0 -and -not $DryRun) {
  Copy-Item $patchPath "$patchPath.bak-setup" -Force -ErrorAction SilentlyContinue
  [System.IO.File]::WriteAllText($patchPath, ($existing.TrimEnd() + "`n" + ($append -join '')), $Utf8)
}

Write-Host ''
Write-Host '完成。重启 DSH 桌面版后生效。' -ForegroundColor Green
Write-Host '注意：' -ForegroundColor Yellow
Write-Host '  · 带 config 的 patch 行不支持热挂载，必须重启宿主' -ForegroundColor DarkGray
Write-Host '  · argo 需要本机 Python 3.9+ 与 PyYAML；缺了就 pip install pyyaml' -ForegroundColor DarkGray
