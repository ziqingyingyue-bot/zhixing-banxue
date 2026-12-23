<#
.SYNOPSIS
  行知伴学 · 本地 MySQL 实例管理（portable，免安装、免管理员）。

.DESCRIPTION
  默认使用用户目录下的 portable MySQL 8.4：
    MYSQL_HOME    默认 %LOCALAPPDATA%\Programs\mysql-8.4.0-winx64\mysql-8.4.0-winx64
    MYSQL_INI     默认 %LOCALAPPDATA%\MySQL\my.ini
    MYSQL_DATA_DIR 默认 %LOCALAPPDATA%\MySQL\data
  三个路径都可以用环境变量覆盖；端口取 DB_PORT，默认 3306。

.EXAMPLE
  powershell -NoProfile -File scripts/db.ps1 status
  powershell -NoProfile -File scripts/db.ps1 init     # 初始化数据目录 + 建库
  powershell -NoProfile -File scripts/db.ps1 migrate  # 执行 migrations/*.sql
  powershell -NoProfile -File scripts/db.ps1 check     # 实库校验（42 表 / 列 / 字符集）
  powershell -NoProfile -File scripts/db.ps1 dump      # 导出交付用快照 db/zhixing_banxue.sql
  powershell -NoProfile -File scripts/db.ps1 stop
#>
param(
  [Parameter(Position = 0)]
  [ValidateSet('status', 'start', 'stop', 'init', 'migrate', 'check', 'dump')]
  [string]$Command = 'status'
)
$ErrorActionPreference = 'Stop'

$MysqlHome = $env:MYSQL_HOME
if (-not $MysqlHome) { $MysqlHome = Join-Path $env:LOCALAPPDATA 'Programs\mysql-8.4.0-winx64\mysql-8.4.0-winx64' }
$Ini    = if ($env:MYSQL_INI)      { $env:MYSQL_INI }      else { Join-Path $env:LOCALAPPDATA 'MySQL\my.ini' }
$DataDir = if ($env:MYSQL_DATA_DIR) { $env:MYSQL_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'MySQL\data' }
$DbPort = if ($env:DB_PORT) { [int]$env:DB_PORT } else { 3306 }
$DbName = if ($env:DB_NAME) { $env:DB_NAME } else { 'zhixing_banxue' }

$Mysqld = Join-Path $MysqlHome 'bin\mysqld.exe'
$Mysql  = Join-Path $MysqlHome 'bin\mysql.exe'
$MysqlAdmin = Join-Path $MysqlHome 'bin\mysqladmin.exe'
$ServerDir = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path $Mysqld)) {
  Write-Host "找不到 mysqld：$Mysqld" -ForegroundColor Red
  Write-Host '设置 MYSQL_HOME 指向 MySQL 安装目录（含 bin/）后重试。' -ForegroundColor Yellow
  exit 1
}

function Get-DbListener {
  Get-NetTCPConnection -LocalPort $DbPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Wait-DbUp([int]$Seconds = 60) {
  for ($i = 0; $i -lt $Seconds * 2; $i++) {
    if (Get-DbListener) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

function Test-MysqlBin {
  if (-not (Test-Path $Ini)) {
    Write-Host "缺少配置文件：$Ini（可参考仓库 docs/06-database-schema.md 的示例）" -ForegroundColor Red
    exit 1
  }
}

switch ($Command) {
  'status' {
    $listener = Get-DbListener
    if (-not $listener) {
      Write-Host "MySQL 未运行（端口 $DbPort）" -ForegroundColor Yellow
      Write-Host "启动：powershell -NoProfile -File scripts/db.ps1 start"
      exit 1
    }
    Test-MysqlBin
    $mysqlArgs = @('-u', 'root', '--protocol=TCP', '-h', '127.0.0.1', '-P', $DbPort, '--default-character-set=utf8mb4')
    & $Mysql @mysqlArgs -e "SELECT VERSION() AS version, @@port AS port, CONCAT(@@character_set_server, ' / ', @@collation_server) AS charset;"
    $uptime = & $Mysql @mysqlArgs -N -e "SELECT ROUND(VARIABLE_VALUE / 60) FROM performance_schema.global_status WHERE VARIABLE_NAME = 'Uptime';"
    $hasDb = & $Mysql @mysqlArgs -N -e "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '$DbName';"
    # 只数业务表，schema_migrations 是执行器自己建的基础设施表
    $tables = & $Mysql @mysqlArgs -N -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DbName' AND TABLE_NAME <> 'schema_migrations';"
    $migs = & $Mysql @mysqlArgs -N -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DbName' AND TABLE_NAME = 'schema_migrations';"
    $dbState = if ($hasDb -eq '1') { "$DbName 已存在" } else { "$DbName 不存在（先 init）" }
    Write-Host "uptime    : $uptime 分钟"
    Write-Host "database  : $dbState"
    Write-Host "tables    : $tables（期望 42；另加 schema_migrations 版本表）"
    Write-Host "pid       : $($listener.OwningProcess)"
  }

  'start' {
    Test-MysqlBin
    if (Get-DbListener) {
      Write-Host "MySQL 已在运行（端口 $DbPort），无需启动" -ForegroundColor Green
      exit 0
    }
    if (-not (Test-Path (Join-Path $DataDir 'mysql'))) {
      Write-Host "数据目录未初始化：$DataDir" -ForegroundColor Red
      Write-Host '先执行：powershell -NoProfile -File scripts/db.ps1 init'
      exit 1
    }
    $p = Start-Process -FilePath $Mysqld -ArgumentList @("--defaults-file=$Ini") -WindowStyle Hidden -PassThru
    if (Wait-DbUp 60) {
      Write-Host "MySQL 已启动，端口 $DbPort（pid $($p.Id)）" -ForegroundColor Green
    } else {
      Write-Host '启动超时，查看错误日志：' -ForegroundColor Red
      Write-Host (Join-Path (Split-Path -Parent $DataDir) 'error.log')
      exit 1
    }
  }

  'stop' {
    if (-not (Get-DbListener)) {
      Write-Host "MySQL 未运行（端口 $DbPort）" -ForegroundColor Yellow
      exit 0
    }
    if (Test-Path $MysqlAdmin) {
      & $MysqlAdmin -u root --protocol=TCP -h 127.0.0.1 -P $DbPort shutdown 2>$null | Out-Null
    }
    for ($i = 0; $i -lt 30; $i++) {
      if (-not (Get-DbListener)) { break }
      Start-Sleep -Milliseconds 300
    }
    if (Get-DbListener) {
      $listener = Get-DbListener
      Stop-Process -Id $listener.OwningProcess -Force
      Start-Sleep -Seconds 1
    }
    Write-Host 'MySQL 已停止' -ForegroundColor Green
  }

  'init' {
    Test-MysqlBin
    if (Test-Path (Join-Path $DataDir 'mysql')) {
      Write-Host "数据目录已初始化，跳过：$DataDir"
    } else {
      New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
      Write-Host '初始化数据目录（root 空密码，仅本地开发）...'
      $p = Start-Process -FilePath $Mysqld -ArgumentList @("--defaults-file=$Ini", '--initialize-insecure') -Wait -PassThru -NoNewWindow
      if ($p.ExitCode -ne 0) {
        Write-Host '初始化失败，查看 error.log' -ForegroundColor Red
        exit 1
      }
    }
    if (-not (Get-DbListener)) {
      Start-Process -FilePath $Mysqld -ArgumentList @("--defaults-file=$Ini") -WindowStyle Hidden | Out-Null
      if (-not (Wait-DbUp 60)) { Write-Host '启动超时' -ForegroundColor Red; exit 1 }
    }
    & $Mysql -u root --protocol=TCP -h 127.0.0.1 -P $DbPort -e "CREATE DATABASE IF NOT EXISTS $DbName CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
    Write-Host "库 $DbName 已就绪" -ForegroundColor Green
    Write-Host '下一步：powershell -NoProfile -File scripts/db.ps1 migrate'
  }

  'migrate' {
    if (-not (Get-DbListener)) { Write-Host 'MySQL 未运行，先 start' -ForegroundColor Red; exit 1 }
    Push-Location $ServerDir
    try { & node scripts/migrate.js } finally { Pop-Location }
  }

  'check' {
    if (-not (Get-DbListener)) { Write-Host 'MySQL 未运行，先 start' -ForegroundColor Red; exit 1 }
    Push-Location $ServerDir
    try { & node scripts/check-db.js } finally { Pop-Location }
  }

  # 导出交付用快照：结构 + 数据，前面加中文说明头。
  # 直接打包数据目录不可行（InnoDB 二进制文件 200MB+，且不能跨版本/跨机器）。
  'dump' {
    if (-not (Get-DbListener)) { Write-Host 'MySQL 未运行，先 start' -ForegroundColor Red; exit 1 }
    $mysqldump = Join-Path $MysqlHome 'bin\mysqldump.exe'
    if (-not (Test-Path $mysqldump)) { Write-Host "找不到 mysqldump：$mysqldump" -ForegroundColor Red; exit 1 }
    $outDir = Join-Path $ServerDir 'db'
    $out = Join-Path $outDir "$DbName.sql"
    $tmpDump = Join-Path $env:TEMP "zxb-$DbName-dump.sql"
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    & $mysqldump -u root --protocol=TCP -h 127.0.0.1 -P $DbPort --default-character-set=utf8mb4 --single-transaction --set-gtid-purged=OFF --skip-triggers --databases $DbName --result-file=$tmpDump
    if ($LASTEXITCODE -ne 0) { Write-Host 'mysqldump 失败' -ForegroundColor Red; exit 1 }
    $ver = (& $Mysql -u root --protocol=TCP -h 127.0.0.1 -P $DbPort -N -e 'SELECT VERSION();')
    $tables = (& $Mysql -u root --protocol=TCP -h 127.0.0.1 -P $DbPort -N -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$DbName' AND TABLE_NAME<>'schema_migrations';")
    $migs = (& $Mysql -u root --protocol=TCP -h 127.0.0.1 -P $DbPort -N -D $DbName -e 'SELECT COUNT(*) FROM schema_migrations;')
    $header = @"
-- ============================================================
-- 行知伴学 · 数据库快照（由 scripts/db.ps1 dump 生成）
-- 生成时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
-- 内容：库 $DbName 的完整结构 + 数据
--       $tables 张业务表 + schema_migrations（$migs 条迁移记录）
-- 来源：MySQL $ver，utf8mb4 / utf8mb4_0900_ai_ci，default-time-zone=+08:00
--
-- 导入：
--   mysql -u root -p --default-character-set=utf8mb4 < server/db/$DbName.sql
--   （含 CREATE DATABASE IF NOT EXISTS 与 DROP TABLE IF EXISTS，可重复导入）
--
-- 另一条路：不导入本文件，直接 npm run db init && npm run db migrate，
-- 由 migrations/001~012 建出等价结构。两条路二选一即可。
-- ============================================================

"@
    $body = [System.IO.File]::ReadAllText($tmpDump, [System.Text.Encoding]::UTF8)
    $text = ($header -replace "`r`n", "`n") + ($body -replace "`r`n", "`n")
    [System.IO.File]::WriteAllText($out, $text, (New-Object System.Text.UTF8Encoding($false)))
    Remove-Item $tmpDump -Force -ErrorAction SilentlyContinue
    Write-Host "已导出：$out（$([math]::Round((Get-Item $out).Length/1KB,1)) KB，$tables 张业务表）" -ForegroundColor Green
  }
}
