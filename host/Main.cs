using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.Diagnostics;

partial class Finals:Form {
 [DllImport("user32.dll")]static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
 static Stopwatch watch=Stopwatch.StartNew();
 WebView2 web=new WebView2{Dock=DockStyle.Fill};
 CoreWebView2 core {get{return web.CoreWebView2;}}
 bool ready,closing,restoring;
 static string folder=AppDomain.CurrentDomain.BaseDirectory;
 [STAThread]static void Main(){
  SetProcessDpiAwarenessContext(new IntPtr(-4));
#if TEST
  Guid runId;if(!Guid.TryParse(Environment.GetEnvironmentVariable("FINALS_TEST_ID"),out runId))runId=Guid.NewGuid();
  root=Path.Combine(Path.GetTempPath(),"FinalsTest-"+runId.ToString("N"));
#endif
  using(var mutex=new Mutex(false,"Local\\Finals-"+Path.GetFileName(root))){
   try{if(!mutex.WaitOne(0))return;}catch(AbandonedMutexException){}
   Application.EnableVisualStyles();
   try{Init();Application.Run(new Finals());}
   catch(Exception e){
#if TEST
    File.WriteAllText(Path.Combine(folder,"error.txt"),e.ToString());
#else
    GC.KeepAlive(e); MessageBox.Show("启动失败，请检查本地存储空间和 WebView2 运行时。","Finals");
#endif
   }
  }
 }
 Finals(){
   Text="Finals";StartPosition=FormStartPosition.Manual;
   Rectangle a=Screen.PrimaryScreen.WorkingArea;double k;
   using(var g=Graphics.FromHwnd(IntPtr.Zero))k=g.DpiX/96;
   int w=Math.Min((int)(1210*k),a.Width*94/100),h=Math.Min((int)(830*k),a.Height*94/100);
   Bounds=new Rectangle(a.X+(a.Width-w)/2,a.Y+(a.Height-h)/2,w,h);
   try{var b=File.ReadAllText(Path.Combine(root,"bounds")).Split(',').Select(Int32.Parse).ToArray();
    var r=new Rectangle(b[0],b[1],b[2],b[3]);if(Screen.AllScreens.Any(x=>x.WorkingArea.Contains(r)))Bounds=r;
   }catch{}
   MinimumSize=new Size((int)(580*k),(int)(440*k));
   Controls.Add(web);
   Shown+=async delegate{
    try{
     var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,"browser"));
     await web.EnsureCoreWebView2Async(env);
     core.Settings.AreDevToolsEnabled=false;core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.IsStatusBarEnabled=false;
     core.Settings.IsPasswordAutosaveEnabled=false;core.Settings.IsGeneralAutofillEnabled=false;
     core.SetVirtualHostNameToFolderMapping("finals.test",Path.Combine(folder,"ui"),CoreWebView2HostResourceAccessKind.Deny);
     core.NavigationStarting+=(o,e)=>{if(e.Uri!="https://finals.test/index.html")e.Cancel=true;};
     core.NewWindowRequested+=(o,e)=>e.Handled=true;
     core.PermissionRequested+=(o,e)=>e.State=CoreWebView2PermissionState.Deny;
     core.WebMessageReceived+=Receive;
     #if TEST
     core.NavigationCompleted+=async(o,e)=>{
       await Task.Delay(1800);
       if(!IsDisposed)File.WriteAllText(Path.Combine(folder,"dom.txt"),e.IsSuccess+" "+await core.ExecuteScriptAsync("document.body.innerText.slice(0,600)+' '+window.errors"));
     };
     await core.AddScriptToExecuteOnDocumentCreatedAsync("window.errors=[];window.addEventListener('error',e=>errors.push(e.message+'@'+e.filename+':'+e.lineno));window.onunhandledrejection=e=>errors.push(String(e.reason));");
#endif
     core.Navigate("https://finals.test/index.html");
    }catch{MessageBox.Show("WebView2 初始化失败");Close();}
   };
   FormClosing+=(o,e)=>{
    if(restoring){e.Cancel=true;return;}
    if(ready&&!closing){e.Cancel=true;Send(new{eventName="close"});return;}
    if(hot!=0)UnregisterHotKey(Handle,hot);
    try{var r=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;File.WriteAllText(Path.Combine(root,"bounds"),String.Join(",",r.X,r.Y,r.Width,r.Height));}catch{}
   };
 }
 void Send(object o){if(!IsDisposed&&!closing)core.PostWebMessageAsJson(Json.Serialize(o));}
 SemaphoreSlim disk=new SemaphoreSlim(1);
 async Task<object> Disk(Func<object> action){
   await disk.WaitAsync();try{return await Task.Run(action);}finally{disk.Release();}
 }
 class Call {public int id{get;set;} public string op{get;set;} public string arg{get;set;} public string ext{get;set;} public string url{get;set;} public string key{get;set;} public string model{get;set;} public string payload{get;set;} }
 async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs ev){
  if(ev.Source!="https://finals.test/index.html")return;
  var m=Json.Deserialize<Call>(ev.WebMessageAsJson);
  object result=null;
  try{
   switch(m.op){
    case "load":restoring=false;result=new{state=await Disk(()=>Sql(db,query)),hasKey=File.Exists(keyFile)};break;
    case "ready":ready=true;result=watch.ElapsedMilliseconds;break;
    case "save":if(restoring)break;result=await Disk(()=>Sql(db,"insert or replace into workspace values(1,?)",m.arg));break;
    case "key":SetKey(m.key,m.url);break;
    case "api":result=await Request(m);break;
    case "cancel":Cancel(m.arg);break;
    case "store":result=await Disk(()=>Store(Convert.FromBase64String(m.arg),m.ext));break;
    case "read":if(!ValidName(m.arg))throw new IOException();result=await Disk(()=>Convert.ToBase64String(File.ReadAllBytes(Path.Combine(data,m.arg))));break;
    case "convert":if(!ValidName(m.arg))throw new IOException();result=await ConvertOffice(m.arg);break;
    case "hot":result=Register(m.arg);break;
    case "capture":CaptureArea();break;
    case "backup":case "restore":case "print":
     bool restore=m.op=="restore",pdf=m.op=="print";
     using(FileDialog d=restore?(FileDialog)new OpenFileDialog():new SaveFileDialog{FileName="Finals-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")}){
       d.Filter=pdf?"A4 文档|*.pdf":"Finals 备份|*.zip";
       if(d.ShowDialog(this)!=DialogResult.OK)break;
       if(pdf){
        result=await Print(d.FileName);
       }else {
        restoring=restore;
        try{result=await Disk(()=>{if(restore)Restore(d.FileName);else Backup(d.FileName);return true;});}
        catch{restoring=false;throw;}
       }
     }break;
    case "reload":ready=false;core.Reload();break;
    case "exit":closing=true;Close();return;
#if TEST
    case "report":File.WriteAllText(Path.Combine(folder,"report.txt"),m.arg);break;
    case "screen":using(var s=File.Create(Path.Combine(folder,"check.png")))await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,s);break;
    case "testbackup":result=await Disk(()=>{var zip=Path.Combine(root,"test.zip");Backup(zip);using(var check=System.IO.Compression.ZipFile.OpenRead(zip))if(check.Entries.Any(item=>item.Name=="account.bin"))return false;Sql(db,"delete from workspace");Restore(zip);File.WriteAllText(zip,"broken");try{Restore(zip);return false;}catch{return Sql(db,query)!=null&&Secret("","https://test.invalid")=="ephemeral-fixture";}});break;
    case "office":if(new[]{"doc","docx","ppt","pptx"}.Contains(m.arg)&&File.Exists(Path.Combine(folder,"sample."+m.arg)))result=Store(File.ReadAllBytes(Path.Combine(folder,"sample."+m.arg)),m.arg);break;
    case "narrow":Width=1010;break;
    case "snipCheck":result=await SnipChecks();break;
    case "errors":result=await ErrorChecks();break;
    case "scan":var path=Path.Combine(folder,"scan.pdf");if(await Print(path))result=Store(File.ReadAllBytes(path),"pdf");break;
    case "pdfpath":result=Store(File.ReadAllBytes(Path.Combine(folder,"check.pdf")),"pdf");break;
    case "testpdf":result=await Print(Path.Combine(folder,"check.pdf"));break;
#endif
   }
   Send(new{m.id,result});
  }catch(Exception e){
   Send(new{m.id,error=e is ApiError?e.Message:m.op=="restore"?"备份损坏、版本不符或空间不足，当前数据未替换":m.op=="convert"?"无法转换，请另存为 PDF":"操作失败，请检查文件和磁盘空间后重试"});
  }
 }
 Task<bool> Print(string path){
   var p=core.Environment.CreatePrintSettings();p.PageWidth=8.2677;p.PageHeight=11.6929;
   p.MarginBottom=p.MarginTop=p.MarginLeft=p.MarginRight=0;p.ShouldPrintHeaderAndFooter=false;
   return core.PrintToPdfAsync(path,p);
 }
 static Task<string> ConvertOffice(string name){
   var done=new TaskCompletionSource<string>();
   var thread=new Thread((ThreadStart)delegate{
    dynamic app=null,doc=null;string temp=Path.Combine(root,Guid.NewGuid()+".pdf");
    bool word=name.EndsWith(".doc");
    try{
     if(!word&&!name.EndsWith(".ppt")&&!name.EndsWith(".pptx"))throw new IOException();
     app=Activator.CreateInstance(Type.GetTypeFromProgID(word?"Word.Application":"PowerPoint.Application"));
     int old=(int)app.AutomationSecurity;app.AutomationSecurity=3;
     try{
       if(word){app.DisplayAlerts=0;doc=app.Documents.Open(Path.Combine(data,name),false,true,false,Visible:false);doc.ExportAsFixedFormat(temp,17);}
       else{doc=app.Presentations.Open(Path.Combine(data,name),-1,0,0);doc.SaveAs(temp,32);}
     }finally{app.AutomationSecurity=old;}
     done.TrySetResult(Store(File.ReadAllBytes(temp),"pdf"));
    }catch(Exception e){done.TrySetException(e);}
    finally{try{if(doc!=null)doc.Close();if(app!=null&&word)app.Quit(0);if(app!=null&&!word&&app.Presentations.Count==0)app.Quit();File.Delete(temp);}catch{}}
   });thread.IsBackground=true;thread.SetApartmentState(ApartmentState.STA);thread.Start();return done.Task;
 }
}








