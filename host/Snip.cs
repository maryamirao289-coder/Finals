using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Runtime.InteropServices;
partial class Finals {
 [DllImport("user32.dll")]static extern bool RegisterHotKey(IntPtr hwnd,int id,uint mods,uint vk);
 [DllImport("user32.dll")]static extern bool UnregisterHotKey(IntPtr hwnd,int id);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr w);
 int hot;string combo;
 bool Register(string keys){
   if(combo==keys)return true;
   var parts=keys.Split('+');uint mod=0x4000;
   foreach(string s in parts.Take(parts.Length-1))mod|=s=="Alt"?1u:s=="Ctrl"?2u:s=="Shift"?4u:0u;
   Keys k;int id=hot==1?2:1;
   if(mod==0x4000||!Enum.TryParse<Keys>(parts.Last(),true,out k)||!RegisterHotKey(Handle,id,mod,(uint)k))return false;
   if(hot!=0)UnregisterHotKey(Handle,hot);combo=keys;hot=id;return true;
 }
 protected override void WndProc(ref Message m){
   base.WndProc(ref m);if(m.Msg==0x312&&ready)CaptureArea();
   if(m.Msg==0x7e&&WindowState==FormWindowState.Normal&&!Screen.AllScreens.Any(x=>x.WorkingArea.IntersectsWith(Bounds)))Location=Screen.PrimaryScreen.WorkingArea.Location;
 }
 bool capturing;
#if TEST
 [DllImport("user32.dll")]static extern IntPtr SendMessage(IntPtr h,int m,IntPtr w,IntPtr l);
 string testAction=null;
 string testOutcome;
 async System.Threading.Tasks.Task<string> SnipChecks(){
   using(var target=new Form{StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.None,BackColor=Color.FromArgb(31,93,173),Size=new Size(440,360),TopMost=true}){
    target.Show();target.Activate();
    await System.Threading.Tasks.Task.Delay(250);
    target.BringToFront();target.Refresh();
    testPoint=target.PointToScreen(new Point(35,45));
    foreach(string key in new[]{"Esc","收藏","讲解","解答","同类题"}){
      testAction=key;
      testOutcome="";
      SendMessage(Handle,0x312,new IntPtr(hot),IntPtr.Zero);
      if(testOutcome!=key){testAction=null;return key+" failed "+testOutcome;}
    }
    testAction=null;return "ok";
   }
 }
 Point testPoint;
#endif
 void CaptureArea(){
  if(capturing)return;
  capturing=true;
  IntPtr prior=GetForegroundWindow();
  try{
   Rectangle all=SystemInformation.VirtualScreen;
   using(var shot=new Bitmap(all.Width,all.Height))
   using(var mask=new Form{FormBorderStyle=FormBorderStyle.None,TopMost=true,ShowInTaskbar=false,StartPosition=FormStartPosition.Manual,Bounds=all,Cursor=Cursors.Cross,KeyPreview=true}){
    using(var g=Graphics.FromImage(shot))g.CopyFromScreen(all.Location,Point.Empty,all.Size);
    Point start=Point.Empty;Rectangle box=Rectangle.Empty;bool drag=false,done=false;
    string action=null;
    mask.Paint+=(o,e)=>{
      e.Graphics.DrawImageUnscaled(shot,0,0);
      using(var shade=new SolidBrush(Color.FromArgb(100,0,0,0)))e.Graphics.FillRectangle(shade,mask.ClientRectangle);
      if(box.Width>0&&box.Height>0){e.Graphics.DrawImage(shot,box,box,GraphicsUnit.Pixel);e.Graphics.DrawRectangle(Pens.DeepSkyBlue,box);}
    };
    mask.KeyDown+=(o,e)=>{if(e.KeyCode==Keys.Escape){
#if TEST
      testOutcome="Esc";
#endif
      mask.Close();}};
    mask.MouseDown+=(o,e)=>{if(done)return;drag=true;start=e.Location;mask.Capture=true;};
    mask.MouseMove+=(o,e)=>{if(!drag)return;
      box=Rectangle.Intersect(new Rectangle(Point.Empty,all.Size),new Rectangle(Math.Min(start.X,e.X),Math.Min(start.Y,e.Y),Math.Abs(start.X-e.X),Math.Abs(start.Y-e.Y)));mask.Invalidate();
    };
    mask.MouseUp+=(o,e)=>{
     drag=false;mask.Capture=false;if(done||box.Width<3||box.Height<3)return;done=true;
     var area=Screen.FromPoint(Cursor.Position).Bounds;area.Offset(-all.X,-all.Y);
     int unit=Math.Max(75,area.Width/24);
     var panel=new FlowLayoutPanel{Size=new Size(unit*4+8,unit*2),BackColor=Color.White,Cursor=Cursors.Default};
     panel.Location=new Point(Math.Max(area.Left,Math.Min(box.Right-panel.Width,area.Right-panel.Width)),Math.Max(area.Top,Math.Min(box.Bottom+8,area.Bottom-panel.Height)));
     var preview=new PictureBox{Image=shot.Clone(box,shot.PixelFormat),SizeMode=PictureBoxSizeMode.Zoom,Size=new Size(unit*4,unit*4/3)};
     panel.Controls.Add(preview);mask.FormClosed+=delegate{preview.Image.Dispose();};
     foreach(var word in new[]{"解答","讲解","同类题","收藏"}){
      var b=new Button{Text=word,FlatStyle=FlatStyle.Flat,Margin=Padding.Empty,Size=new Size(unit,unit/2),ForeColor=Color.FromArgb(0,102,204)};
      b.FlatAppearance.BorderSize=0;b.Click+=delegate{action=word;mask.Close();};panel.Controls.Add(b);
     }
     mask.Controls.Add(panel);
    };
    mask.Shown+=delegate{mask.Bounds=all;mask.Activate();
#if TEST
     if(testAction!=null){
       mask.BeginInvoke((Action)delegate{
         if(testAction=="Esc"){SendMessage(mask.Handle,0x100,new IntPtr(27),IntPtr.Zero);if(testOutcome!="Esc")mask.Close();return;}
         Point pt=mask.PointToClient(testPoint);
         SendMessage(mask.Handle,0x201,new IntPtr(1),new IntPtr(pt.X+pt.Y*65536));
         SendMessage(mask.Handle,0x200,new IntPtr(1),new IntPtr(pt.X+160+(pt.Y+90)*65536));
         SendMessage(mask.Handle,0x202,IntPtr.Zero,new IntPtr(pt.X+160+(pt.Y+90)*65536));
         var button=mask.Controls.OfType<FlowLayoutPanel>().SelectMany(p=>p.Controls.OfType<Button>()).FirstOrDefault(b=>b.Text==testAction);
         if(button!=null)button.PerformClick();else mask.Close();
       });
     }
#endif
    };mask.ShowDialog();
    if(action==null){SetForegroundWindow(prior);return;}
    using(var crop=shot.Clone(box,shot.PixelFormat))using(var buffer=new MemoryStream()){
      #if TEST
      if(testAction!=null){
       testOutcome=crop.Width==160&&crop.Height==90&&crop.GetPixel(60,50).ToArgb()==Color.FromArgb(31,93,173).ToArgb()?action:"pixels "+crop.Size;
       SetForegroundWindow(prior);return;
      }
#endif
      crop.Save(buffer,System.Drawing.Imaging.ImageFormat.Png);
      if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;Activate();
      Send(new{eventName="snip",action,bits=Convert.ToBase64String(buffer.ToArray())});
    }
   }
  }finally{capturing=false;}
 }
}




