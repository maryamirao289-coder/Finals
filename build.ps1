param([switch]$Test)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if(!(Test-Path lib)){New-Item -ItemType Directory lib}
if(!(Test-Path lib/web.zip)){Invoke-WebRequest https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg -OutFile lib/web.zip}
if((Get-FileHash lib/web.zip).Hash -ne '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'){throw 'SDK hash'}
if(!(Test-Path node_modules/katex)){npm ci --omit=optional --ignore-scripts}
$out=if($Test){'test-bin'}else{'release'}
New-Item -Force -ItemType Directory "$out/ui/vendor" | Out-Null
tar -xf lib/web.zip -C lib LICENSE.txt NOTICE.txt lib/net462 runtimes/win-x64/native/WebView2Loader.dll
Copy-Item lib/LICENSE.txt,lib/NOTICE.txt $out
Copy-Item lib/lib/net462/*.dll,lib/runtimes/win-x64/native/WebView2Loader.dll $out
Copy-Item ui/* "$out/ui" -Recurse -Force
$v="$out/ui/vendor"
Copy-Item node_modules/katex/dist/katex.min.*,node_modules/katex/dist/fonts,node_modules/katex/dist/contrib/auto-render.min.js,node_modules/jszip/dist/jszip.min.js,node_modules/lucide/dist/umd/lucide.min.js,node_modules/pdfjs-dist/cmaps,node_modules/pdfjs-dist/standard_fonts $v -Recurse -Force
Copy-Item node_modules/pdfjs-dist/build/pdf.min.mjs "$v/pdf.js"
Copy-Item node_modules/pdfjs-dist/build/pdf.worker.min.mjs "$v/pdf.worker.js"
foreach($p in 'katex','lucide','pdfjs-dist','jszip'){Get-ChildItem node_modules/$p/LICENSE* | Copy-Item -Destination "$v/$p-license.txt" -Force}
$flags=@()
if($Test){$flags+= '/define:TEST'}
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /out:$out/Finals.exe /r:$out/Microsoft.Web.WebView2.Core.dll /r:$out/Microsoft.Web.WebView2.WinForms.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @flags $((Get-ChildItem host/*.cs).FullName)
if($LASTEXITCODE){throw 'Build failed'}
if($Test){node --test tests/rules.test.mjs; if($LASTEXITCODE){throw 'Tests failed'}}


if($Test){
(Get-Content -Raw "$out/ui/bridge.js").Replace("// TEST_TRANSPORT","if(window.fixture)return window.fixture(prompt,images,onText);")|Set-Content -Encoding utf8 "$out/ui/bridge.js"
Get-Content -Raw -Encoding utf8 tests/desktop.mjs | Add-Content -Encoding utf8 "$out/ui/app.js"}



