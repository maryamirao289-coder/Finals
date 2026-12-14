using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

partial class Finals {
 static JavaScriptSerializer Json {get{return new JavaScriptSerializer{MaxJsonLength=int.MaxValue,RecursionLimit=140};}}
 static string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Finals");
 static string data {get{return Path.Combine(root,"data");}}
 static string db {get{return Path.Combine(data,"study.db");}}
 static string keyFile {get{return Path.Combine(root,"account.bin");}}
 static string Secret(string value,string url){
   if(!String.IsNullOrEmpty(value))return value;
   return File.Exists(keyFile)?Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(keyFile),Encoding.UTF8.GetBytes(url),DataProtectionScope.CurrentUser)):"";
 }
 static void SetKey(string value,string url){
   if(value.Length==0)return;
   File.WriteAllBytes(keyFile+".tmp",ProtectedData.Protect(Encoding.UTF8.GetBytes(value),Encoding.UTF8.GetBytes(url),DataProtectionScope.CurrentUser));
   if(File.Exists(keyFile))File.Replace(keyFile+".tmp",keyFile,null);else File.Move(keyFile+".tmp",keyFile);
 }
 [DllImport("winsqlite3",CharSet=CharSet.Unicode)]static extern int sqlite3_open16(string name,out IntPtr handle);
 [DllImport("winsqlite3")]static extern int sqlite3_close(IntPtr h);
 [DllImport("winsqlite3",CharSet=CharSet.Unicode)]static extern int sqlite3_prepare16_v2(IntPtr h,string sql,int count,out IntPtr stmt,IntPtr tail);
 [DllImport("winsqlite3")]static extern int sqlite3_step(IntPtr stmt);
 [DllImport("winsqlite3")]static extern int sqlite3_finalize(IntPtr stmt);
 [DllImport("winsqlite3")]static extern IntPtr sqlite3_column_text16(IntPtr stmt,int n);
 [DllImport("winsqlite3",CharSet=CharSet.Unicode)]static extern int sqlite3_bind_text16(IntPtr stmt,int i,string s,int size,IntPtr free);
 static string Sql(string file,string sql,string value=null){
   IntPtr h=IntPtr.Zero,s=IntPtr.Zero;
   try{
     if(sqlite3_open16(file,out h)!=0||sqlite3_prepare16_v2(h,sql,-1,out s,IntPtr.Zero)!=0)throw new IOException();
     if(value!=null&&sqlite3_bind_text16(s,1,value,-1,new IntPtr(-1))!=0)throw new IOException();
     int code=sqlite3_step(s);
     if(code==100)return Marshal.PtrToStringUni(sqlite3_column_text16(s,0));
     if(code!=101)throw new IOException(); return null;
   }finally{if(s!=IntPtr.Zero)sqlite3_finalize(s);if(h!=IntPtr.Zero)sqlite3_close(h);}
 }
 const string query="select body from workspace where id=1";
 static void Init(){
   Directory.CreateDirectory(root);
   if(!Directory.Exists(data)&&Directory.Exists(data+".previous"))Directory.Move(data+".previous",data);
   Directory.CreateDirectory(data);
   if(Sql(db,"pragma user_version")=="0"){
     if(new FileInfo(db).Length>0)File.Copy(db,db+".v0",true);
     Sql(db,"create table if not exists workspace(id integer primary key,body text not null)");
     Sql(db,"pragma user_version=1");
   }
   if(Sql(db,"pragma user_version")!="1")throw new IOException();
 }
 static string Hash(Stream s){using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(s)).Replace("-","").ToLowerInvariant();}
 static string Digest(string file){using(var s=File.OpenRead(file))return Hash(s);}
 static string Store(byte[] bytes,string ext){
   if(!Regex.IsMatch(ext,@"^(pdf|docx?|pptx?|png|jpeg|jpg|webp|txt)$"))throw new Exception();
   string name=Hash(new MemoryStream(bytes))+"."+ext,path=Path.Combine(data,name);
   if(!File.Exists(path)){File.WriteAllBytes(path+".tmp",bytes);File.Move(path+".tmp",path);}
   return name;
 }
 static bool ValidName(string name){return Regex.IsMatch(name,@"\A[a-f0-9]{64}\.(pdf|docx?|pptx?|png|jpeg|jpg|webp|txt)\z");}
 static string[] Assets(string body){
   return Regex.Matches(body??"","\"([a-f0-9]{64}\\.[a-z]{3,4})\"").Cast<Match>().Select(m=>m.Groups[1].Value).Where(ValidName).Distinct().ToArray();
 }
 static void Backup(string dest){
   var list=new Dictionary<string,string>();
   string temp=dest+".part-"+Guid.NewGuid().ToString("N");using(var z=ZipFile.Open(temp,ZipArchiveMode.Create)){
     foreach(var name in Assets(Sql(db,query)).Concat(new[]{"study.db"})){
       string path=Path.Combine(data,name);list.Add(name,Digest(path));z.CreateEntryFromFile(path,name,CompressionLevel.Fastest);
     }
     using(var writer=new StreamWriter(z.CreateEntry("v1.json").Open()))writer.Write(Json.Serialize(list));
   }
   
   if(File.Exists(dest))File.Replace(temp,dest,null);else File.Move(temp,dest);
 }
 static void Restore(string file){
   string stage=Path.Combine(root,Guid.NewGuid().ToString("N"));
   Directory.CreateDirectory(stage);
   try{
    using(var z=ZipFile.OpenRead(file)){
     var manifest=z.GetEntry("v1.json");
     if(manifest==null||manifest.Length>8000000)throw new IOException();
     Dictionary<string,string> list;
     using(var reader=new StreamReader(manifest.Open()))list=Json.Deserialize<Dictionary<string,string>>(reader.ReadToEnd());
     if(z.Entries.Count!=list.Count+1||z.Entries.Sum(e=>e.Length)>new DriveInfo(Path.GetPathRoot(root)).AvailableFreeSpace-50000000)throw new IOException();
     foreach(var pair in list){
       if(pair.Key!="study.db"&&!ValidName(pair.Key))throw new IOException();
       string p=Path.Combine(stage,pair.Key);z.GetEntry(pair.Key).ExtractToFile(p);
       if(Digest(p)!=pair.Value||(pair.Key!="study.db"&&!pair.Key.StartsWith(pair.Value+".")))throw new IOException();
     }
     string copy=Path.Combine(stage,"study.db");
     if(!list.ContainsKey("study.db")||Sql(copy,"pragma integrity_check")!="ok"||Sql(copy,"pragma user_version")!="1")throw new IOException();
     string body=Sql(copy,query);
     if(body!=null){
       var state=Json.Deserialize<Dictionary<string,object>>(body);
       if(!state.ContainsKey("courses")||!(state["courses"] is System.Collections.ArrayList)||Assets(body).Any(a=>!list.ContainsKey(a)))throw new IOException();
     }
    }
    Backup(Path.Combine(root,"before-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".zip"));
    string old=data+".previous";
    if(Directory.Exists(old))Directory.Delete(old,true);
    Directory.Move(data,old);
    try{Directory.Move(stage,data);}catch{Directory.Move(old,data);throw;}
   }finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
 }
}


