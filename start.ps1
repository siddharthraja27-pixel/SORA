# Build the site and open it at http://localhost:3000. Needs only Node.js.
$ErrorActionPreference = "Stop"
if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
    throw "Something is already running on port 3000. Close the old SORA window, then run this again."
}
Set-Location "$PSScriptRoot\frontend"
if (-not (Test-Path node_modules)) { npm install }
npm run build
if ($LASTEXITCODE -ne 0) { throw "The build failed." }
npm run start
