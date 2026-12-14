param([int]$Times=2)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$path=(Resolve-Path "$PSScriptRoot\..\release\Finals.exe").Path
if(Get-Process Finals -ErrorAction Ignore|Where-Object {$_.Path -eq $path}){throw 'Close release first'}
$condition=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,'添加课程')
for($i=1;$i -le $Times;$i++){
 Start-Sleep -Milliseconds 1000
 $w=[Diagnostics.Stopwatch]::StartNew()
 & $path
 do{
  Start-Sleep -Milliseconds 40
  $p=Get-Process Finals -ErrorAction Ignore | Where-Object {$_.Path -eq $path}
  if($p -and $p.MainWindowHandle -ne [IntPtr]::Zero){
   $win=[Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
   $button=$win.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)
   if($button){break}
  }
 }while($w.ElapsedMilliseconds -lt 12000)
 Write-Output "$i $($w.ElapsedMilliseconds) ms $($p.MainWindowTitle) $($button.Current.Name)"
 if(!$p.CloseMainWindow() -or !$p.WaitForExit(6500)){throw 'Close failed'}
}


