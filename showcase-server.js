// Public, read-only feature showcase. Intentionally never imports db.js or server.js.
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const defaultRoot=path.resolve(__dirname,'public');
const pages=new Set(['showcase.html','guided-exam.html','chart.html','chart-display.html','exam-lab.html','refraction-simulation.html','refraction.html','eyewear.html','frame-master.html']);
const assets=new Set(['showcase.css','app.css','bv-toss.css','guided-exam.css','chart.css','chart-display.css','frame-master.css','bv-theme.css','exam-demo.js','exam-core.js','exam-decision.js','exam-evidence.js','exam-route.js','exam-device-core.js','instrument-core.js','instrument-ui.js','refraction-core.js','refraction-plan.js','guided-exam.js','chart-core.js','chart-render.js','chart-ui.js','chart-display.js','exam-cases.js','exam-lab.js','refraction-simulation.js','refraction-simulation-ui.js','refraction.js','bv-size-engine.js','eyewear-core.js','eyewear-observations.js','eyewear.js','frame-master-ui.js']);
const type={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
const common={family:'SHOWCASE',size:'M',source:'manufacturer',reference:'가상 시연 규격 · 제품 실측값 아님',material:'아세테이트',enabled:true};
const front={code:'DEMO-F-M',rev:1,data:{...common,label:'가상 클래식 프런트 M',A:52,B:41,DBL:18,ED:58,frontWidth:140,hingeGap:132,faceForm:4,pad:'고정형'}};
const temple={code:'DEMO-T-L',rev:1,data:{...common,size:'L',label:'가상 템플 L',length:150,shape:'곧음'}};
const combination={code:'DEMO-ML',rev:1,available:true,data:{brand:'BETTERVISION 가상',line:'대중',model:'가상 클래식',label:'가상 프런트 M / 템플 L',front:{code:front.code,rev:1},temple:{code:temple.code,rev:1},enabled:true}};
function json(res,status,value){res.writeHead(status,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))}
function createHandler({root=defaultRoot,prefix=""}={}){
 if(prefix!==""&&prefix!=="/showcase")throw Error("invalid demo mount");
 return function respond(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), serial=()');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'");
 if(!['GET','HEAD'].includes(req.method))return json(res,405,{ok:false,error:'시연 환경에서는 기록을 전송하거나 저장할 수 없습니다.'});
 let p;try{p=decodeURIComponent(new URL(req.url,'http://showcase.invalid').pathname)}catch{return json(res,400,{ok:false,error:'잘못된 요청'})}
 if(prefix){if(p===prefix){res.writeHead(302,{Location:prefix+'/'});return res.end()}if(!p.startsWith(prefix+'/'))return json(res,404,{ok:false,error:'시연 경로 없음'});p=p.slice(prefix.length)}
 if(p==='/health')return json(res,200,{ok:true,mode:'showcase',database:false,write:false});
 if(p==='/api/frame-master')return json(res,200,{ok:true,demo:true,fronts:[front],temples:[temple],combinations:[combination],posCounts:[]});
 if(p==='/api/me')return json(res,200,{ok:true,authOn:false,user:null,showcase:true});
 if(p.startsWith('/api/'))return json(res,403,{ok:false,error:'가상 시연 전용입니다. 실제 고객 데이터 접근 또는 저장은 불가합니다.'});
 const rel=p==='/'||p==='/index.html'?'showcase.html':p.slice(1);
 if(!pages.has(rel)&&!(rel.startsWith('assets/')&&assets.has(rel.slice(7)))){res.writeHead(302,{Location:prefix+'/showcase.html'});return res.end()}
 const file=path.join(root,rel);fs.readFile(file,(err,data)=>{if(err)return json(res,404,{ok:false,error:'파일 없음'});
  if(prefix){const ext=path.extname(file);if(ext==='.html')data=Buffer.from(data.toString('utf8').replace(/(href|src)="\/(?!\/)/g,'$1="'+prefix+'/'));else if(ext==='.js')data=Buffer.from(data.toString('utf8').replace(/(['"])\/api\//g,'$1'+prefix+'/api/'));}
  res.writeHead(200,{'Content-Type':type[path.extname(file)]});res.end(req.method==='HEAD'?undefined:data)});
 }
}
function createServer(){return http.createServer(createHandler())}
if(require.main===module)createServer().listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('BETTERVISION read-only showcase · no database'));
module.exports={createServer,createHandler,pages,assets};
