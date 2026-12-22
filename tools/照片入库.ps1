# 照片入库：把新照片压进 media/ph，并把名称与参数写回 index.html 的摄影区数据
# 用法：
#   .\tools\照片入库.ps1 -Folder "C:\路径\新照片" -Cat campus
#   .\tools\照片入库.ps1 -Folder "C:\路径\新照片" -Cat portrait -DryRun
#   .\tools\照片入库.ps1 -Refresh            # 图片被替换后，只重算比例与张数
param(
  [string]$Folder = '',
  [ValidateSet('campus','city','arch','event','portrait','comm')]
  [string]$Cat = 'campus',
  [string]$Repo = 'C:\Users\陈立佳\Documents\Codex\2026-12-14\new-chat-2\publish18',
  [switch]$Refresh,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$ff = 'C:\Users\陈立佳\AppData\Local\Programs\PotPlayer\ffmpeg.exe'
$idx = Join-Path $Repo 'index.html'
$namesFile = Join-Path $Repo 'tools\photo-names.json'

if(-not (Test-Path $idx)){ throw "找不到 $idx" }

# ---------- 工具函数 ----------
function Get-Exif($path){
  try{
    $img = [System.Drawing.Image]::FromFile($path)
    $tags = @{ 0x920A='Focal'; 0x829D='FNum'; 0x829A='Expo'; 0x8827='ISO' }
    $d = @{}
    foreach($p in $img.PropertyItems){
      if(-not $tags.ContainsKey($p.Id)){ continue }
      $k = $tags[$p.Id]
      if($k -eq 'ISO'){ $d.ISO = [System.BitConverter]::ToUInt16($p.Value,0) }
      else { $d[$k] = [System.BitConverter]::ToUInt32($p.Value,0) / [System.BitConverter]::ToUInt32($p.Value,4) }
    }
    $img.Dispose()
    return $d
  } catch { return $null }
}

function Get-Param($path){
  $e = Get-Exif $path
  if(-not $e){ return '' }
  $s = @()
  if($e.Focal){ $s += [string][math]::Round($e.Focal) + 'mm' }
  if($e.FNum){ $s += 'f/' + [math]::Round($e.FNum,1) }
  if($e.Expo){
    if($e.Expo -ge 1){ $s += [string][math]::Round($e.Expo,1) + 's' }
    else { $s += '1/' + [string][math]::Round(1 / $e.Expo) + 's' }
  }
  if($e.ISO){ $s += 'ISO' + $e.ISO }
  return ($s -join ' · ')
}

function Read-Index($path){
  $t = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  $i0 = $t.IndexOf('var PH = [')
  $i1 = $t.IndexOf('];', $i0)
  if($i0 -lt 0 -or $i1 -lt 0){ throw 'index.html 里没找到 PH 数据块' }
  return @{ text = $t; start = $i0 + 9; end = $i1; data = ($t.Substring($i0 + 9, $i1 - $i0 - 9) | ConvertFrom-Json) }
}

function Write-Index($ctx, $ph){
  # prefix 到 "var PH = " 为止，suffix 从原数组末尾的 "];" 里只取 ";"，括号由这里补
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('[')
  $ci = 0
  foreach($c in $ph){
    if($ci -gt 0){ [void]$sb.Append(',') }
    [void]$sb.Append('{"id":"' + $c.id + '","name":"' + $c.name + '","en":"' + $c.en + '","line":"' + $c.line + '","cover":"' + $c.cover + '","items":[')
    $ii = 0
    foreach($it in $c.items){
      if($ii -gt 0){ [void]$sb.Append(',') }
      [void]$sb.Append('{"s":"' + $it.s + '","t":"' + $it.t + '","m":"' + $it.m + '","kb":' + $it.kb + ',"ar":' + $it.ar + '}')
      $ii++
    }
    [void]$sb.Append(']}')
    $ci++
  }
  [void]$sb.Append(']')
  $t = $ctx.text.Substring(0, $ctx.start) + $sb.ToString() + $ctx.text.Substring($ctx.end + 1)
  [System.IO.File]::WriteAllText($ctx.path, $t, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-Ratio($path){
  try{
    $img = [System.Drawing.Image]::FromFile($path)
    $r = [math]::Round($img.Width / $img.Height, 3)
    $img.Dispose()
    if($r -gt 0){ return $r }
  } catch {}
  $line = & $ff -hide_banner -i $path 2>&1 | Select-String 'Video:.*, (\d{2,5})x(\d{2,5})' | Select-Object -First 1
  if($line){
    $m = [regex]::Match($line.Line, '(\d{2,5})x(\d{2,5})')
    return [math]::Round([double]$m.Groups[1].Value / [double]$m.Groups[2].Value, 3)
  }
  return 1.5
}

# ---------- 读数据与名称表 ----------
$ctx = Read-Index $idx
$ctx.path = $idx
$PH = $ctx.data
$names = @{}
if(Test-Path $namesFile){
  $raw = Get-Content -LiteralPath $namesFile -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach($p in $raw.PSObject.Properties){ $names[$p.Name] = $p.Value }
}

# ---------- 刷新模式：重算比例与张数 ----------
if($Refresh){
  $n = 0
  foreach($c in $PH){
    foreach($it in $c.items){
      $p = Join-Path $Repo ($it.s -replace '/','\')
      if(Test-Path $p){ $it.ar = Get-Ratio $p; $n++ }
    }
    $cnt = $c.items.Count
    $c.line = [regex]::Replace($c.line, '·\s*\d+\s*张', "· $cnt 张")
  }
  if($DryRun){ "DryRun：将重算 $n 张比例" }
  else { Write-Index $ctx $PH; "已刷新 $n 张比例与各组张数" }
  return
}

# ---------- 入库模式 ----------
if(-not $Folder){ throw '请用 -Folder 指定新照片所在文件夹，或用 -Refresh' }
if(-not (Test-Path $Folder)){ throw "找不到文件夹 $Folder" }

$exts = '*.jpg','*.jpeg','*.png','*.webp','*.JPG','*.JPEG'
$files = Get-ChildItem $Folder -File -Include $exts -Recurse | Sort-Object Name
if(-not $files){ '文件夹里没有图片'; return }

$catObj = $PH | Where-Object { $_.id -eq $Cat } | Select-Object -First 1
if(-not $catObj){ throw "数据里没有分区 $Cat" }

# 现有最大编号
$maxN = 0
foreach($f in (Get-ChildItem (Join-Path $Repo 'media\ph') -File)){
  $m = [regex]::Match($f.BaseName, '^' + $Cat + '-(\d+)$')
  if($m.Success){ $maxN = [math]::Max($maxN, [int]$m.Groups[1].Value) }
}

$added = @()
foreach($f in $files){
  $maxN++
  $targetName = ('{0}-{1:d2}.webp' -f $Cat, $maxN)
  $target = Join-Path $Repo "media\ph\$targetName"
  $title = if($names.ContainsKey($f.Name)){ $names[$f.Name].t } else { '' }
  $param = if($names.ContainsKey($f.Name) -and $names[$f.Name].m){ $names[$f.Name].m } else { Get-Param $f.FullName }

  if($DryRun){
    "DryRun：$($f.Name) → media/ph/$targetName ｜ 名称:" + ($(if($title){$title}else{'（待填）'})) + " ｜ 参数:" + ($(if($param){$param}else{'（无 EXIF）'}))
  } else {
    # 长边 1600 压成 webp
    & $ff -y -hide_banner -loglevel error -i $f.FullName -vf "scale='if(gt(iw,ih),1600,-2)':'if(gt(iw,ih),-2,1600)'" -c:v libwebp -quality 82 "$target"
    if(-not (Test-Path $target)){ "转换失败：$($f.Name)"; continue }
    $ar = Get-Ratio $target
    $kb = [math]::Round((Get-Item $target).Length / 1KB)
    $catObj.items += [pscustomobject]@{ s = "media/ph/$targetName"; t = $(if($title){$title}else{'待命名'}); m = $param; kb = $kb; ar = $ar }
  }
  $added += [pscustomobject]@{ 原名 = $f.Name; 站内 = $targetName; 名称 = $title; 参数 = $param }
}

if(-not $DryRun){
  $cnt = $catObj.items.Count
  $catObj.line = [regex]::Replace($catObj.line, '·\s*\d+\s*张', "· $cnt 张")
  Write-Index $ctx $PH
  "已入库 " + $added.Count + " 张，写入 " + $Cat + " 分组，现共 $cnt 张"
}

# ---------- 待命名清单 ----------
$todo = $added | Where-Object { -not $_.名称 }
if($todo){
  ''
  '以下照片还没有名称，把名字填到 tools\photo-names.json 再跑一次 -Refresh 即可（key 用原始文件名）：'
  $todo | ForEach-Object { "  " + $_.原名 + "  → " + $_.站内 }
}
$added | Format-Table 原名,站内,名称,参数 -AutoSize
