$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
$dir=(Resolve-Path ../test-bin).Path
$word=New-Object -ComObject Word.Application
try{
 $doc=$word.Documents.Add()
 $doc.Content.Text="复变函数 第一章"+[char]13+"例题 求简单极点的留数"
 $doc.SaveAs2("$dir\sample.docx",16)
 $doc.SaveAs2("$dir\sample.doc",0)
 $doc.Close(0)
}finally{$word.Quit(0)}
$ppt=New-Object -ComObject PowerPoint.Application
try{
 $pres=$ppt.Presentations.Add(0)
 foreach($n in 1,2){
  $slide=$pres.Slides.Add($n,12)
  $box=$slide.Shapes.AddTextbox(1,80,120,500,100)
  $box.TextFrame.TextRange.Text="复变函数 第 $n 讲"
 }
 $pres.SaveAs("$dir\sample.pptx",24)
 $pres.SaveAs("$dir\sample.ppt",1)
 $pres.Close()
}finally{if($ppt.Presentations.Count -eq 0){$ppt.Quit()}}
