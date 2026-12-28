// Keep verified parts across reloads, even if the next request is interrupted.
const base = new URL('../data/',location.href)
const sleep = ms=>new Promise(resolve=>setTimeout(resolve,ms))

async function download(url,read,retrying) {
  for (let attempt=0; ; attempt++) {
    const controller=new AbortController()
    let timer
    // A slow connection can take longer than 20 s per part. Only time out stalls.
    function reset() {
      clearTimeout(timer)
      timer=setTimeout(()=>controller.abort(),20000)
    }
    try {
      reset()
      const response=await fetch(url,{redirect:'error',cache:attempt?'reload':'no-cache',
        signal:controller.signal})
      if (!response.ok) throw Error('HTTP '+response.status)
      const stream=response.body.pipeThrough(new TransformStream({
        transform(chunk,out) { reset();out.enqueue(chunk) }
      }))
      return await read(new Response(stream))
    } catch(e) {
      if (attempt===2 || !navigator.onLine) throw e
      retrying(attempt+1)
      await sleep(800*(attempt+1))
    } finally { clearTimeout(timer) }
  }
}

async function unpack(response,hash) {
  const raw=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',raw))
  if (Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==hash)
    throw Error('资源校验失败')
  return new Blob([raw])
}

async function part(cache,hash,retrying) {
  const url=new URL(hash+'.bin',base)
  if (cache) {
    try {
      const saved=await cache.match(url)
      if (saved) return await unpack(saved,hash)
    } catch { /* Replace an invalid cache entry with a verified response. */ }
  }
  return download(url,async response=>{
    const packed=await response.blob()
    const bytes=await unpack(new Response(packed),hash)
    if (cache) await cache.put(url,new Response(packed)).catch(()=>{})
    return bytes
  },retrying)
}

async function prepareResources(report) {
  const {parts,files}=await download(new URL('pack.json',base),r=>r.json(),n=>report(0,0,n))
  const total=parts.reduce((n,[,size])=>n+size,0)
  let cache
  try { cache=await caches.open('beyond-frame-v1') } catch { /* Storage disabled. */ }
  const chunks=[]
  let next=0, bytes=0, failure
  report(0,total)
  async function load() {
    while (!failure && next<parts.length) {
      const index=next++, [hash,size]=parts[index]
      try {
        chunks[index]=await part(cache,hash,n=>report(bytes,total,n))
        bytes+=size
        report(bytes,total)
      } catch(e) { failure=e }
    }
  }
  await Promise.all([load(),load(),load()])
  if (failure) throw failure
  const bundle=new Blob(chunks), assets={}
  let offset=0
  for (const [name,size,script] of files) {
    const type=script?'text/javascript':name==='ort'?'application/wasm':'application/octet-stream'
    const file=bundle.slice(offset,offset+size,type)
    assets[name]=script ? URL.createObjectURL(file) : file
    offset+=size
  }
  return assets
}


// Keep the verified assets here. Retire the two large workers between stages.
let assets, active, photo
function render({id,date,quality,settings,preview}) {
  run(id,'render',{photo,date,quality,settings,preview})
}
function run(id,stage,data) {
  const worker=new Worker(assets[stage],{type:stage==='portrait'?'classic':'module'})
  active=worker
  worker.onerror=()=>{
    if (worker!==active) return
    worker.terminate()
    active=null
    postMessage({id,error:'无法启动制作程序，请使用新版 Chrome 或 Edge。'})
  }
  worker.onmessage=({data:d})=>{
    if (worker!==active) return
    if (d.subject || d.jpg || d.error) {
      worker.terminate()
      active=null
    }
    if (d.subject) {
      photo=d
      render(data)
    } else postMessage({id,...d},d.bitmap?[d.bitmap]:[])
  }
  // Keep one finished cutout here. Transferring its buffers would detach them on first use.
  worker.postMessage({...data,assets})
}

onmessage=async ({data})=>{
  if (data.prepare) {
    try {
      assets=await prepareResources((bytes,total,retry)=>postMessage({bytes,total,retry}))
      postMessage({ready:true})
    } catch(e) {
      console.error(e)
      postMessage({ready:false})
    }
  } else if (data.redraw || data.exportDraft) {
    active?.postMessage(data)
  } else if (data.cancel || data.forgetPhoto) {
    active?.terminate()
    active=null
    if (data.forgetPhoto) photo=null
  } else if (photo) render(data)
  else run(data.id,'portrait',data)
}
