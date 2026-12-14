param([switch]$Office)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$exe=Join-Path $PSScriptRoot 'test-bin\Finals.exe'
if(Get-Process Finals -ErrorAction Ignore|Where-Object {$_.Path -eq $exe}){throw 'Close test application first'}
./build.ps1 -Test
if($Office){& ./tests/office.ps1; Set-Location $PSScriptRoot}
$report=Join-Path $PSScriptRoot 'test-bin\report.txt'
if(Test-Path $report){Clear-Content $report}
$env:FINALS_TEST_ID=[guid]::NewGuid().ToString('N')
& $exe
try{
 for($i=0;$i -lt 300;$i++){
  Start-Sleep -Milliseconds 500
  if(Test-Path $report){
   $text=Get-Content -Raw $report
   if($text -cmatch 'RESTART\s*$'){
    $proc=Get-Process Finals|Where-Object {$_.Path -eq $exe}
    if(!$proc.CloseMainWindow() -or !$proc.WaitForExit(8000)){throw 'Restart failed'}
    Clear-Content $report
    Start-Sleep -Milliseconds 800
    & $exe
    continue
   }
   if($text -match 'PASS|Error:|failed'){break}
  }
 }
 Write-Output $text
 if($text -notmatch 'PASS'){throw 'Desktop test failed'}
}finally{
 $p=Get-Process Finals -ErrorAction Ignore|Where-Object {$_.Path -eq $exe}
 if($p){[void]$p.CloseMainWindow();[void]$p.WaitForExit(6000)}
 $tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
 $tempData=[IO.Path]::GetFullPath((Join-Path $tempRoot ("FinalsTest-"+$env:FINALS_TEST_ID)))
 if($tempData.StartsWith($tempRoot) -and (Split-Path $tempData -Leaf) -match '^FinalsTest-[a-f0-9]{32}$' -and (Test-Path $tempData)){
  Start-Sleep -Milliseconds 1200
  Remove-Item -LiteralPath $tempData -Recurse -Force
 }
 Remove-Item Env:FINALS_TEST_ID
}


