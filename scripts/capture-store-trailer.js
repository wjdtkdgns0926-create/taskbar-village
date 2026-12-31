'use strict';

// Records the production game renderer in a private loopback-only browser.
// This script never accesses the installed app, user saves, or keyboard hooks.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const root=path.resolve(__dirname,'..');
const variant=process.argv.includes('--v3')?3:process.argv.includes('--v2')?2:1;
const out=path.join(root,'store-preparation','trailer',...(variant>=2?['v'+variant]:[]));
const sourceRoot=path.join(root,'src');
const sourceFolder=path.join(out,'audio-source');
const wave=fs.readdirSync(sourceFolder).find(name=>name.endsWith('.wav'));
if(!wave)throw new Error('Missing original score WAV');
const assets={
  '/trailer/music.wav':path.join(sourceFolder,wave),
  '/trailer/key-ko.png':path.join(root,'store-preparation','artwork','selected','Glyph-Invasion-ko.png'),
  '/trailer/key-en.png':path.join(root,'store-preparation','artwork','selected','Glyph-Invasion-en.png')
};
if(variant>=2)assets['/trailer/hands.gif']=path.join(out,'assets',variant===3?'typing-desk.gif':'typing-hands.gif');
const pageScript=fs.readFileSync(path.join(__dirname,'store-trailer-page.js'),'utf8');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'glyph-trailer-'));
const duration=52;
const languages=process.argv.slice(2).filter(x=>['ko','en'].includes(x));
const requested=languages.length?languages:['ko','en'];
const offline=process.argv.includes('--offline');
const audioOnly=process.argv.includes('--audio-only');
const direct=process.argv.includes('--direct');
const edge=process.env.EDGE_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.wav':'audio/wav','.gif':'image/gif'};

function connect(url){
  const ws=new WebSocket(url), pending=new Map();let next=0;
  ws.addEventListener('message',event=>{
    const msg=JSON.parse(event.data),call=pending.get(msg.id);
    if(!call)return;
    pending.delete(msg.id);clearTimeout(call.timer);
    if(msg.error)call.reject(new Error(JSON.stringify(msg.error)));else call.resolve(msg.result);
  });
  return new Promise((resolve,reject)=>{
    ws.addEventListener('open',()=>resolve({
      close:()=>ws.close(),
      call(method,params={},timeout=20000){
        return new Promise((resolve,reject)=>{
          const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timed out: '+method));},timeout);
          pending.set(id,{resolve,reject,timer});
          ws.send(JSON.stringify({id,method,params}));
        });
      }
    }),{once:true});
    ws.addEventListener('error',reject,{once:true});
  });
}
async function main(){
  fs.mkdirSync(out,{recursive:true});
  fs.mkdirSync(path.join(out,'working'),{recursive:true});
  const server=http.createServer((req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const upload=pathname.match(/^\/trailer\/output\/(ko|en)\.(mp4|webm|gvt)$/);
      if(req.method==='POST'&&upload&&requested.includes(upload[1])){
        const file=audioOnly?path.join(out,'working','real-time-score-and-effects.'+upload[2]):path.join(upload[2]==='gvt'?path.join(out,'working'):out,`Glyph-Invasion-trailer-${upload[1]}.${upload[2]}`);
        const partial=file+'.partial';
        const stream=fs.createWriteStream(partial);
        let bytes=0;
        req.on('data',chunk=>{bytes+=chunk.length;if(bytes>200*1024*1024)req.destroy();});
        req.on('aborted',()=>stream.destroy());
        stream.on('error',()=>{if(!res.headersSent)res.writeHead(500).end();});
        req.pipe(stream);
        stream.on('finish',()=>{
          if(bytes<100000){res.writeHead(400).end('recording too small');return;}
          fs.renameSync(partial,file);
          console.log('Saved',path.basename(file),bytes,'bytes');
          res.writeHead(200).end('ok');
        });
        return;
      }
      if(req.method!=='GET'){res.writeHead(405).end();return;}
      const file=assets[pathname]||path.resolve(sourceRoot,'.'+pathname);
      const type=types[path.extname(file)];
      if(!type||(!assets[pathname]&&!file.startsWith(sourceRoot+path.sep))||!fs.statSync(file).isFile()){
        res.writeHead(404).end();return;
      }
      res.writeHead(200,{'Content-Type':type,'Content-Length':fs.statSync(file).size,'Cache-Control':'no-store'});
      fs.createReadStream(file).pipe(res);
    }catch{res.writeHead(404).end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const url=`http://127.0.0.1:${server.address().port}/renderer/preview.html`;
  const child=spawn(edge,[
    '--headless=new','--disable-gpu','--disable-background-networking','--disable-breakpad',
    '--disable-crash-reporter','--disable-extensions','--disable-renderer-backgrounding',
    '--disable-background-timer-throttling','--autoplay-policy=no-user-gesture-required',
    '--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
    `--user-data-dir=${profile}`,direct?url:'about:blank'
  ],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let errorTail='';child.stderr.on('data',c=>{errorTail=(errorTail+c).slice(-2500);});
  let client;
  try{
    const portPath=path.join(profile,'DevToolsActivePort');
    for(let i=0;i<150&&!fs.existsSync(portPath);i++){
      if(child.exitCode!==null)throw new Error(errorTail||'Browser stopped');
      await delay(100);
    }
    const port=fs.readFileSync(portPath,'utf8').split(/\r?\n/)[0];
    console.log('Local browser ready');
    let tabs=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    if(direct){for(let i=0;i<40&&!tabs.some(t=>t.type==='page'&&t.url===url);i++){await delay(250);tabs=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();}}
    client=await connect((tabs.find(t=>t.type==='page'&&t.url===(direct?url:'about:blank'))||tabs.find(t=>t.type==='page')).webSocketDebuggerUrl);
    const call=client.call;
    await call('Page.enable');
    await call('Runtime.enable');
    await call('Network.enable');
    await call('Network.setBlockedURLs',{urls:['https://*']});
    await call('Emulation.setDeviceMetricsOverride',{width:960,height:540,deviceScaleFactor:2,mobile:false,screenWidth:960,screenHeight:540});
    // Reproducible scenes across languages. Only the capture browser is affected.
    await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{let n=0x7c62a1d9;Math.random=()=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return n/4294967296;};})()`});
    console.log('Connected to isolated browser');
    const evaluate=async(expression,timeout=20000)=>{
      const res=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeout);
      if(res.exceptionDetails)throw new Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);
      return res.result.value;
    };
    for(const lang of requested){
      if(!direct){await call('Runtime.evaluate',{expression:'setTimeout(()=>location.href='+JSON.stringify(url)+',0)'});await delay(250);}
      else {if(requested.length>1)throw new Error('Direct navigation takes one locale per run'); const current=await evaluate('location.href');console.log('Browser page',current);if(current!==url){await call('Runtime.evaluate',{expression:'setTimeout(()=>location.href='+JSON.stringify(url)+',0)'},5000);await delay(500);}}
      let ready=false;
      for(let i=0;i<150;i++){
        try{ready=await evaluate(`typeof draw==='function' && typeof battle!=='undefined' &&
          [atlas,natureAtlas,childAtlas,lifeAtlas,workAtlas].every(a=>a?.complete&&a.naturalWidth>0) &&
          natureTexture!==natureAtlas`,2000);if(ready)break;}catch{}
        await delay(100);
      }
      if(!ready){console.log(await evaluate(`({url:location.href,ready:document.readyState,draw:typeof draw,body:document.body?.innerText?.slice(0,200),atlas:typeof atlas!=='undefined'&&[atlas,natureAtlas,childAtlas,lifeAtlas,workAtlas].map(a=>[a?.complete,a?.naturalWidth]),nature:typeof natureTexture!=='undefined'&&natureTexture!==natureAtlas})`,3000).catch(()=>null));throw new Error('Game renderer did not load');}
      console.log(offline?'Encoding fixed-frame footage':'Recording',lang,'at 1920x1080 for',duration,'seconds');
      await evaluate(pageScript);
      // The page records and uploads the actual Canvas stream directly to this
      // process through loopback. No video bytes are transported through CDP.
      const result=await evaluate(`recordGlyphTrailer(${JSON.stringify(lang)},${duration},${offline},${variant},${audioOnly})`,offline?420000:110000);
      console.log('Recording result',JSON.stringify(result));
      fs.writeFileSync(audioOnly?path.join(out,'working','realtime-capture.json'):path.join(out,`capture-${lang}.json`),JSON.stringify(result,null,2)+'\n');
    }
  }finally{
    client?.close();child.kill();server.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
