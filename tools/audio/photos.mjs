import fs from 'node:fs'
import sharp from 'sharp'
const queue = JSON.parse(fs.readFileSync('content/photo-credits.json','utf8'))
fs.mkdirSync('public/photos',{recursive:true})
async function download(){
  while(queue.length){
    const {file,image,license}=queue.shift()
    if(!/^photos\/[\w-]+\.jpg$/.test(file)||!/^https:\/\/(images\.rawpixel\.com|cdn\.stocksnap\.io)\//.test(image)||license!=='CC0 1.0') throw Error(file)
    const path='public/'+file
    if(fs.existsSync(path)) continue
    try{
      const res=await fetch(image,{signal:AbortSignal.timeout(25000)})
      if(!res.ok)throw Error(String(res.status))
      const bytes=Buffer.from(await res.arrayBuffer())
      await sharp(bytes).stats()
      fs.writeFileSync(path,bytes)
    }catch(e){console.error(file,e.cause?.code??e.message);process.exitCode=1}
  }
}
await Promise.all(Array.from({length:4},download))
