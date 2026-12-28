const fs=require('node:fs'),path=require('node:path');
const publicDir=path.resolve(__dirname,'../../public');
let html=fs.readFileSync(path.join(publicDir,'mobile.html'),'utf8');
html=html.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; frame-src \'none\'; connect-src \'none\';"><script>window.BV_APP_CONFIG={role:"__BV_ROLE__",demo:true};</script>');
html=html.replace(/<script src="(\/assets\/[a-z-]+\.js)"><\/script>/g,(_,src)=>'<script>'+fs.readFileSync(path.join(publicDir,src.replace(/^\//,'')),'utf8').replace(/<\/script/gi,'<\\/script')+'</script>');
if(/<script src=/.test(html))throw Error('오프라인 자산 누락');
fs.writeFileSync(path.resolve(__dirname,'../demo.generated.js'),'export default '+JSON.stringify(html)+';\n');
