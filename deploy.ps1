# Deploy to IIS server
$deployPath = "\\ISTTURWEB-D03\Sites\www\devops-reports.test.veripark.com"

Write-Host "Building client..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\client"
npm run build
Pop-Location

Write-Host "Deploying to $deployPath ..." -ForegroundColor Cyan

# Copy server files (excluding dev files)
# Create a clean package.json without the file:.. dependency
$pkg = Get-Content "$PSScriptRoot\server\package.json" -Raw | ConvertFrom-Json
$pkg.dependencies.PSObject.Properties.Remove("testsuite-status")
$pkg.PSObject.Properties.Remove("devDependencies")
$cleanPkg = $pkg | ConvertTo-Json -Depth 10
$cleanPkg | Set-Content (Join-Path $deployPath "package.json") -Force
Write-Host "  Created clean package.json" -ForegroundColor Gray

$serverFiles = @(
    "server\index.js",
    "server\web.config"
)

foreach ($file in $serverFiles) {
    $dest = Join-Path $deployPath ($file -replace "^server\\", "")
    $destDir = Split-Path $dest -Parent
    if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Path $destDir -Force | Out-Null }
    Copy-Item "$PSScriptRoot\$file" $dest -Force
    Write-Host "  Copied $file" -ForegroundColor Gray
}

# Copy server subdirectories
$serverDirs = @("routes", "utils")
foreach ($dir in $serverDirs) {
    $src = "$PSScriptRoot\server\$dir"
    $dest = Join-Path $deployPath $dir
    if (-not (Test-Path $dest)) { New-Item -ItemType Directory -Path $dest -Force | Out-Null }
    Copy-Item "$src\*" $dest -Recurse -Force
    Write-Host "  Copied server\$dir\" -ForegroundColor Gray
}

# Copy built client (public folder)
$publicSrc = "$PSScriptRoot\server\public"
$publicDest = Join-Path $deployPath "public"
if (-not (Test-Path $publicDest)) { New-Item -ItemType Directory -Path $publicDest -Force | Out-Null }
Copy-Item "$publicSrc\*" $publicDest -Recurse -Force
Write-Host "  Copied public\" -ForegroundColor Gray

# Install production dependencies on target
Write-Host "Installing production dependencies..." -ForegroundColor Cyan
Push-Location $deployPath
npm install --omit=dev
Pop-Location

Write-Host "`nDeployment complete!" -ForegroundColor Green
Write-Host "Site should be accessible at: https://devops-reports.test.veripark.com" -ForegroundColor Yellow
