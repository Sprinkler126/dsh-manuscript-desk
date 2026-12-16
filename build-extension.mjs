import {mkdir,copyFile,readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const root=fileURLToPath(new URL('.',import.meta.url))
const out=join(root,'../AE-Chrome')
const manifest=JSON.parse(await readFile(join(root,'extension/manifest.json'),'utf8'))
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
if(manifest.version!==pkg.version)throw Error('Update the extension version')
await mkdir(out,{recursive:true})
for(const file of ['manifest.json','popup.html','popup.css','popup.js','phrases.js']) {
  await copyFile(join(root,file==='phrases.js'?'':'extension',file),join(out,file))
}
console.log(out)
