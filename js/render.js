const colorSpace={primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}
const progress=(value,message)=>postMessage({value,message})

async function encoderConfig() {
  const base={width:1080,height:1440,bitrate:18000000,framerate:30,
    latencyMode:'realtime',avc:{format:'avc'}}
  if (typeof VideoEncoder!=='undefined') {
    for (const codec of ['avc1.640029','avc1.4d0029','avc1.420029']) {
      const config={...base,codec}
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config
    }
  }
  throw Error('当前浏览器无法编码 1080p H.264 视频，请在新版 Chrome 或 Edge 中打开。')
}

async function encode(studio,config,muxerURL) {
  const {Muxer,ArrayBufferTarget}=await import(muxerURL)
  const target=new ArrayBufferTarget()
  const muxer=new Muxer({target,video:{codec:'avc',width:1080,height:1440,frameRate:30},fastStart:'in-memory'})
  let error,count=0
  const encoder=new VideoEncoder({
    output(chunk,metadata) {
      if (metadata?.decoderConfig) metadata.decoderConfig.colorSpace=colorSpace
      muxer.addVideoChunk(chunk,metadata)
      count++
    },
    error(e){error=e}
  })
  encoder.configure(config)
  const time=i=>Math.round(i*1000000/30)
  try {
    for (let i=0;i<108;i++) {
      if (error) throw error
      const frame=new VideoFrame(studio.frame(i),{format:'I420',codedWidth:1080,codedHeight:1440,
        colorSpace,timestamp:time(i),duration:time(i+1)-time(i)})
      encoder.encode(frame,{keyFrame:i%30===0})
      frame.close()
      if (encoder.encodeQueueSize>3)
        await new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true}))
      progress(40+Math.floor(57*(i+1)/108),'渲染'+(studio.lite?'轻量':'原画')+' · '+(i+1)+' / 108 帧')
    }
    await encoder.flush()
    if (error || count!==108) throw error || Error('视频编码不完整，请重试。')
    muxer.finalize()
    return new Blob([target.buffer],{type:'video/mp4'})
  } finally {
    if (encoder.state!=='closed') encoder.close()
  }
}

async function motionPhoto(cover,video,template) {
  const exif='45786966000049492a0008000000020069870400010000002600000097880300'+
    '0100000001000000000000000200978801000100000001000000019a0100010000000100000000000000'
  const xml=(await template.text()).replaceAll('{length}',String(video.size))
  const xmp=new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0'+xml)
  function app1(bytes) {
    const size=bytes.length+2
    return new Blob([new Uint8Array([255,225,size>>8,size&255]),bytes])
  }
  return new Blob([cover.slice(0,2),app1(Uint8Array.from(exif.match(/../g),v=>parseInt(v,16))),
    app1(xmp),cover.slice(2),video],{type:'image/jpeg'})
}

let studio,files
async function renderJob({photo,date,quality,assets,settings,preview,redraw,index,quick,exportDraft}) {
  try {
    if (redraw || exportDraft) await studio.update(settings)
    else {
      files=assets
      progress(36,'加载手机模型')
      if (quality==='auto') progress(37,'检测设备渲染速度')
      const {createStudio}=await import(assets.studio)
      studio=await createStudio(photo,date,quality,assets,settings)
    }
    if (preview || redraw) {
      const bitmap=studio.preview(index??108,quick)
      postMessage({bitmap},[bitmap])
      return
    }
    const config=await encoderConfig()
    const cover=await studio.cover()
    const video=await encode(studio,config,files.muxer)
    progress(99,'封装实况照片')
    const jpg=await motionPhoto(cover,video,files.motion)
    postMessage({cover,lite:studio.lite,video,jpg})
  } catch(e) {
    console.error(e)
    postMessage({error:/[\u4e00-\u9fff]/.test(e.message) ? e.message :
      '渲染或编码失败，请试用轻量画质，或在新版 Chrome 中重试。'})
  }
}

// Serialize logo decoding, preview draws and export on the same WebGL context.
let pending=Promise.resolve()
onmessage=({data})=>{pending=pending.then(()=>renderJob(data))}
