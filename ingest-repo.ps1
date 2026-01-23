# PowerShell script to ingest a GitHub repository
# Usage: .\ingest-repo.ps1 -Owner "vercel" -Name "next.js" -Token "YOUR_GITHUB_TOKEN"

param(
    [Parameter(Mandatory=$true)]
    [string]$Owner,
    
    [Parameter(Mandatory=$true)]
    [string]$Name,
    
    [Parameter(Mandatory=$true)]
    [string]$Token,
    
    [string]$ApiUrl = "http://localhost:3002"
)

Write-Host "🚀 Ingesting repository: $Owner/$Name" -ForegroundColor Cyan
Write-Host ""

$body = @{
    owner = $Owner
    name = $Name
    incremental = $true
    githubToken = $Token
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$ApiUrl/api/ingest" `
        -Method POST `
        -Headers @{
            "Content-Type" = "application/json"
        } `
        -Body $body
    
    Write-Host "✅ Success!" -ForegroundColor Green
    Write-Host ""
    Write-Host "Repository ID: $($response.repositoryId)" -ForegroundColor Yellow
    Write-Host "Documents processed: $($response.documentsProcessed)" -ForegroundColor Yellow
    
    if ($response.errors.Count -gt 0) {
        Write-Host ""
        Write-Host "⚠️ Warnings:" -ForegroundColor Yellow
        foreach ($error in $response.errors) {
            Write-Host "  - $error" -ForegroundColor Yellow
        }
    }
    
    Write-Host ""
    Write-Host "📝 Next steps:" -ForegroundColor Cyan
    Write-Host "1. Go to http://localhost:3004" -ForegroundColor White
    Write-Host "2. Select '$Owner/$Name' from the repository dropdown" -ForegroundColor White
    Write-Host "3. Start asking questions!" -ForegroundColor White
    
} catch {
    Write-Host "❌ Error: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails.Message) {
        Write-Host "Details: $($_.ErrorDetails.Message)" -ForegroundColor Red
    }
    exit 1
}

