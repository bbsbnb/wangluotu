'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {generate,modelConfig,saveModelKey} = require('./ai.cjs');

// 适配 Render：优先读取 Render 的 PORT 环境变量
const port = Number(process.env.PORT || process.env.WORKBENCH_PORT || 8769);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('端口必须是 1 至 65535 的整数。');
  process.exit(1);
}
// 改成 0.0.0.0 监听所有网卡
const host = '0.0.0.0';
const origin = 'http://'+host+':'+port;
const openOnStart = process.argv.includes('--open') && process.platform==='win32';

function openBrowser() {
  const browser=spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin+'/'],
    {stdio:'ignore',detached:true,windowsHide:true});
  browser.on('error',()=>console.log('请在浏览器打开 '+origin+'/'));
  browser.unref();
}

const mime = new Map([
  ['/', ['index.html','text/html']], ['/index.html',['index.html','text/html']],
  ...['schedule','charts','workbench','ai-form'].map(name=>['/'+name+'.js',[name+'.js','application/javascript']]),
  ['/workbench.css',['workbench.css','text/css']]
]);

function json(response,status,payload) {
  if(response.destroyed || response.writableEnded) return;
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  response.end(JSON.stringify(payload));
}

let busy = false;
const server=http.createServer(async (request,response)=>{
  // ========== 删掉本地 host 强校验，否则外网访问 403 ==========
  // if(request.headers.host!==host+':'+port && request.headers.host!=='localhost:'+port)
  //   return json(response,403,{error:'请使用本地工作台地址'});

  let url;
  try {url=new URL(request.url,origin);}
  catch {return json(response,400,{error:'请求地址无效'});}

  if(url.pathname==='/api/health' && request.method==='GET')
    return json(response,200,{app:'schedule-workbench'});

  if(url.pathname==='/api/ai/config' && ['GET','PUT'].includes(request.method)) {
    try {
      if(request.method==='PUT') {
        // 跨域 origin 校验适当放宽，Render 域名会是平台分配的域名
        const allowedOrigins = [origin, 'http://localhost:'+port];
        if (!allowedOrigins.includes(request.headers.origin) && request.headers.origin)
          return json(response,403,{error:'请从工作台页面保存配置。'});
        const chunks=[];
        let size=0;
        for await(const chunk of request.iterator({destroyOnReturn:false})) {
          size+=chunk.length;
          if(size>2048) return json(response,413,{error:'API Key 过长。'});
          chunks.push(chunk);
        }
        saveModelKey(Buffer.concat(chunks).toString('utf8'));
      }
      return json(response,200,modelConfig());
    } catch(error) {
      return json(response,error.status || 500,{error:error.status?error.message:'无法读取或保存本地模型配置。'});
    }
  }

  if(url.pathname==='/api/ai/generate' && request.method==='POST') {
    const allowedOrigins = [origin, 'http://localhost:'+port];
    if (!allowedOrigins.includes(request.headers.origin) && request.headers.origin)
      return json(response,403,{error:'请从本地工作台页面发起生成'});
    if(busy) return json(response,409,{error:'已有生成任务进行中'});
    const controller = new AbortController();
    response.on('close',()=>controller.abort());
    const stream = (request.headers.accept || '').includes('application/x-ndjson');
    const send = payload => {
      if(response.destroyed || response.writableEnded) return;
      if(!response.headersSent) response.writeHead(200, {
        'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'
      });
      response.write(JSON.stringify(payload)+'\n');
    };
    busy = true;
    try {
      const result = await generate(request,controller.signal,(step,detail)=>{
        if(stream) send({type:'progress',step,detail});
      });
      if(stream) {send({type:'result',...result});response.end();}
      else json(response,200,result);
    }
    catch(error) {
      if(!controller.signal.aborted) {
        const message=error.status?error.message:'生成失败，请重试';
        if(stream && response.headersSent) {send({type:'error',error:message});response.end();}
        else json(response,error.status || 500,{error:message});
      }
    } finally {busy=false;}
    return;
  }

  const entry = mime.get(url.pathname);
  if(!entry || !['HEAD','GET'].includes(request.method)) return response.writeHead(404).end();
  try {
    const data=await fs.promises.readFile(path.join(__dirname,entry[0]));
    response.writeHead(200,{'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'no-store',
      'Content-Length':data.length,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    response.end(request.method==='HEAD'?undefined:data);
  } catch {
    json(response,500,{error:'工作台文件缺失或无法读取，请重新解压安装包'});
  }
});

server.on('error',async error=>{
  if(error.code==='EADDRINUSE' && openOnStart) {
    try {
      const response=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000),redirect:'error'});
      if(response.ok && (await response.json()).app==='schedule-workbench') {
        openBrowser();
        return;
      }
    } catch {}
  }
  console.error(error.code==='EADDRINUSE'?'端口 '+port+' 已被占用。请关闭占用程序或设置端口。':error.message);
  process.exitCode=1;
});

server.listen(port,host,()=>{
  console.log('施工进度计划工作台 '+origin+'/');
  if(openOnStart) openBrowser();
});
