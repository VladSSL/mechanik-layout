import {build} from 'esbuild'
import {gzipSync} from 'node:zlib'
import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8');
const js=(await build({entryPoints:['src/main.js'],bundle:true,minify:true,write:false,target:'es2020',charset:'utf8',legalComments:'none'})).outputFiles[0].text
const html=read('src/page.html').replace('/*STYLES*/',()=>read('src/styles.css'))
  .replace('%%%SHOP%%%',()=>gzipSync(readFileSync('src/shop.glb'),{level:9}).toString('base64'))
  .replace('/*CODE*/',()=>js.replace(/<\/script/ig,'<\\/script'))
  .replace('<!--NOTICE-->',()=>'<!--'+read('NOTICE.txt')+'-->')
writeFileSync('index.html',html)
console.log('Built self-contained index.html',Buffer.byteLength(html),'bytes')
