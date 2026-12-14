using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using System.Net.Http;
using System.Net.Http.Headers;
partial class Finals{
 class ApiError:Exception{public ApiError(string msg):base(msg){}}
 static HttpClient client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
 Dictionary<string,CancellationTokenSource> running=new Dictionary<string,CancellationTokenSource>();
 SemaphoreSlim limit=new SemaphoreSlim(2);
 void Cancel(string token){if(running.ContainsKey(token))running[token].Cancel();}
 async Task<string> Request(Call m){
  string url=m.url.Trim().TrimEnd('/');
  Uri u;
  if(!Uri.TryCreate(url,UriKind.Absolute,out u)||u.Scheme!="https"||u.UserInfo!=""||u.Query!=""||u.Fragment!="")throw new ApiError("请填写 HTTPS 接口地址");
  if(!url.EndsWith("/chat/completions"))url+=(u.AbsolutePath=="/"?"/v1":"")+"/chat/completions";
  string key;
  try{key=Secret(m.key,m.url);}catch{throw new ApiError("地址已更换，请在设置重新输入密钥");}
  if(key==""||String.IsNullOrWhiteSpace(m.model))throw new ApiError("请填写密钥和模型");
  using(var c=new CancellationTokenSource(150000)){
   running.Add(m.arg,c);bool held=false;
   try{
    await limit.WaitAsync(c.Token);held=true;
    for(int retry=0;;retry++){
     using(var req=new HttpRequestMessage(HttpMethod.Post,url)){
      req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",key);
      req.Content=new StringContent(m.payload,Encoding.UTF8,"application/json");
      using(var res=await client.SendAsync(req,HttpCompletionOption.ResponseHeadersRead,c.Token)){
       int code=(int)res.StatusCode;
       if(code==401||code==403)throw new ApiError("认证失败，请检查 API Key 和权限");
       if(code==404)throw new ApiError("模型或路径不可用，请检查连接设置");
       if(code==429||code==503){
        var h=res.Headers.RetryAfter;
        double seconds=h==null?2:h.Delta.HasValue?h.Delta.Value.TotalSeconds:(h.Date.Value-DateTimeOffset.UtcNow).TotalSeconds;
        if(retry==0&&seconds<=15){await Task.Delay(TimeSpan.FromSeconds(Math.Max(1,seconds)),c.Token);continue;}
        throw new ApiError("服务繁忙或限流，请稍后重试");
       }
       if(!res.IsSuccessStatusCode)throw new ApiError("请求失败 "+code+"，请检查模型、输入长度或图片支持");
       using(var stream=await res.Content.ReadAsStreamAsync())
       using(c.Token.Register(stream.Dispose))
       using(var reader=new StreamReader(stream,Encoding.UTF8)){
        if(res.Content.Headers.ContentType!=null&&res.Content.Headers.ContentType.MediaType=="text/event-stream"){
          string line;while((line=await reader.ReadLineAsync())!=null){
           if(!line.StartsWith("data:"))continue;
           var part=line.Substring(5).Trim();if(part=="[DONE]")return "";if(part!="")Send(new{chunk=m.arg,part});
          }
          throw new ApiError("输出中断，内容不完整，可重试");
        }
        return await reader.ReadToEndAsync();
       }
      }
     }
    }
   }catch(ApiError){throw;}catch{throw new ApiError(c.IsCancellationRequested?"已停止或超时，保留当前内容":"网络不可达或传输中断，请检查连接后重试");}
   finally{if(held)limit.Release();running.Remove(m.arg);}
  }
 }
}

