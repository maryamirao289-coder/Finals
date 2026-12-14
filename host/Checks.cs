#if TEST
using System;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
partial class Finals{
 class Fixture:HttpMessageHandler{
  public int calls;
  public int status;
  protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token){
   calls++;
   var res=new HttpResponseMessage((HttpStatusCode)status);
   res.Headers.RetryAfter=new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(1));
   res.Content=new StringContent("data: {\"choices\":[{\"delta\":{\"content\":\"片段\"}}]}\n",System.Text.Encoding.UTF8,"text/event-stream");
   return Task.FromResult(res);
  }
 }
 async Task<bool> ErrorChecks(){
   var original=client;
   try{
    foreach(var status in new[]{401,429,200}){
     var handler=new Fixture{status=status};
     client=new HttpClient(handler);
     try{await Request(new Call{arg="case",url="https://test.invalid",payload="{}",model="fixture",key="test"});return false;}
     catch(ApiError e){
      if(!e.Message.Contains(status==401?"认证":status==429?"限流":"中断")||handler.calls!=(status==429?2:1))return false;
     }
     client.Dispose();
    }
    return true;
   }finally{client=original;}
 }
}
#endif
