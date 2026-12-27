// Bundles src/ + three.js into ONE self-contained HTML file (double-click to play).
import * as esbuild from 'esbuild';
import fs from 'node:fs'; import http from 'node:http';
async function build(){
  const r=await esbuild.build({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',write:false,target:'es2022',charset:'utf8'});
  const js=r.outputFiles[0].text.replaceAll('</script','<\/script');
  const html=fs.readFileSync('src/index.html','utf8').replace('/*__BUNDLE__*/',()=>js);
  fs.writeFileSync('StarfallFront.html',html); return html;
}
await build(); console.log('built StarfallFront.html');
if(process.argv.includes('--serve')) http.createServer(async(q,s)=>{
  if(q.url.startsWith('/favicon')){s.writeHead(204);return s.end();}
  try{const h=await build(); s.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}); s.end(h);}
  catch(e){s.writeHead(500);s.end(String(e));}
}).listen(5299,'127.0.0.1',()=>console.log('http://localhost:5299'));
