// This worker is retired before the GPU pass to release both WASM heaps.
const status = (value, message) => postMessage({value, message})
const clamp = (x, max = 1) => Math.max(0, Math.min(max, x))
const roundEven = x => x % 1 === .5 ? Math.round(x / 2) * 2 : Math.round(x)

async function decode(file) {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 4096 / Math.max(bmp.width,bmp.height),
    Math.sqrt(12000000 / (bmp.width * bmp.height)))
  const w = Math.round(k * bmp.width), h = Math.round(k * bmp.height)
  const ctx = new OffscreenCanvas(w,h).getContext('2d', {willReadFrequently:true})
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp,0,0,w,h)
  bmp.close()
  const rgba = cv.matFromImageData(ctx.getImageData(0,0,w,h))
  const rgb = new cv.Mat()
  cv.cvtColor(rgba,rgb,cv.COLOR_RGBA2RGB)
  rgba.delete()
  return rgb
}

async function matte(rgb, ort, assets) {
  const w = rgb.cols, h = rgb.rows
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = {mjs:assets.glue,wasm:URL.createObjectURL(assets.ort)}
  status(8,'识别人体范围')
  const person=await ort.InferenceSession.create(await assets.pp.arrayBuffer(),
    {executionProviders:['wasm']})
  const sample=new cv.Mat()
  cv.resize(rgb,sample,new cv.Size(192,192))
  const n=192*192, data=new Float32Array(3*n), region=new cv.Mat(192,192,cv.CV_32F)
  const mirrored=i=>i+191-2*(i%192)
  for (const flip of [false,true]) {
    const px=sample.data
    for (let i=0;i<n;i++) for (let c=0;c<3;c++)
      data[c*n+i]=Math.fround(px[(flip?mirrored(i):i)*3+c]/127.5)-1
    const image=new ort.Tensor('float32',data,[1,3,192,192])
    const res=(await person.run({[person.inputNames[0]]:image}))[person.outputNames[0]]
    const prob=region.data32F, values=res.data
    for (let i=0;i<n;i++) prob[i]=(flip?prob[i]:0)+values[n+(flip?mirrored(i):i)]*.5
    image.dispose()
    res.dispose()
  }
  await person.release()
  const session = await ort.InferenceSession.create(await assets.modnet.arrayBuffer(), {executionProviders:['wasm']})
  const mask = cv.Mat.zeros(h,w,cv.CV_32F)
  const peak = new Uint8Array(w*h)
  for (const size of [800,1248]) {
    status(size===800 ? 12 : 20, size===800 ? '识别人像' : '分离发丝与轮廓')
    const dim = v => Math.max(1,roundEven(v*size/Math.max(w,h)/32))*32
    const a = dim(w), b = dim(h), n = a*b
    const small = new cv.Mat()
    cv.resize(rgb,small,new cv.Size(a,b),0,0,cv.INTER_AREA)
    const data = new Float32Array(n*3), pixels = small.data
    for (let p=0; p<n; p++) {
      for (let c=0; c<3; c++) data[c*n+p] = Math.fround(pixels[3*p+c]/127.5)-1
    }
    small.delete()
    const input = new ort.Tensor('float32',data,[1,3,b,a])
    const output = (await session.run({[session.inputNames[0]]:input}))[session.outputNames[0]]
    const layer = new cv.Mat(b,a,cv.CV_32F)
    layer.data32F.set(output.data)
    output.dispose()
    input.dispose()
    cv.resize(layer,layer,new cv.Size(w,h),0,0,cv.INTER_CUBIC)
    const values=layer.data32F
    for (let i=0;i<peak.length;i++) peak[i]=Math.max(peak[i],255*clamp(values[i])+.5)
    cv.addWeighted(mask,1,layer,size===800 ? .35 : .65,0,mask)
    layer.delete()
  }
  await session.release()
  status(29,'精修人像边缘')
  const gray=new cv.Mat()
  cv.cvtColor(rgb,gray,cv.COLOR_RGB2GRAY)
  gray.convertTo(gray,cv.CV_32F,1/255)
  const m=mask.data32F
  for (let i=0;i<m.length;i++) m[i]=clamp(m[i])
  guided(gray,mask,2*Math.max(3,roundEven(Math.min(w,h)/240))+1,.00056,.92)
  const alpha=new Uint8Array(w*h), fine=mask.data32F
  for (let i=0;i<alpha.length;i++) alpha[i]=255*clamp((fine[i]-.028)/.944)+.5
  mask.delete()

  const top=Math.max(0,Math.floor(region.data32F.findIndex(v=>v>.7)/192))
  const kernel=cv.Mat.ones(5,5,cv.CV_8U)
  cv.dilate(region,sample,kernel)
  cv.resize(region,region,new cv.Size(w,h))
  cv.resize(sample,sample,new cv.Size(w,h))
  const support=region.data32F, broad=sample.data32F
  const end=Math.min(w*h,Math.floor(h*(top/192+.115))*w)
  for (let i=0;i<end;i++) support[i]=Math.max(support[i],.85*broad[i])
  const k=2*roundEven(Math.min(w,h)/64)+1
  const pixels=rgb.data
  for (let i=0;i<support.length;i++) broad[i]=pixels[i*3]/255
  guided(sample,region,k,.0005)
  sample.delete()
  guided(gray,region,k,.0005)
  kernel.delete()
  gray.delete()
  combineForeground(alpha,region,peak)
  region.delete()
  return alpha
}

// Human segmentation excludes phones and other objects even when the matte is accurate.
// Only restore compact, opaque regions that touch a confident part of the person.
function combineForeground(alpha,region,peak) {
  const w=region.cols, h=region.rows
  const candidate=new cv.Mat(h,w,cv.CV_8U), adjacent=new cv.Mat(h,w,cv.CV_8U)
  const fg=candidate.data, body=adjacent.data, conf=region.data32F
  for (let i=0;i<alpha.length;i++) {
    fg[i]=peak[i]>127 && conf[i]<.5
    body[i]=alpha[i]>200 && conf[i]>=.5
  }
  const labels=new cv.Mat(), stats=new cv.Mat(), centers=new cv.Mat()
  const count=cv.connectedComponentsWithStats(candidate,labels,stats,centers)
  const near=cv.Mat.ones(3,3,cv.CV_8U)
  cv.dilate(adjacent,adjacent,near)
  const sums=new Float64Array(count), contacts=new Uint32Array(count), keep=new Uint8Array(count)
  const ids=labels.data32S, rows=stats.data32S, touch=adjacent.data
  for (let i=0;i<alpha.length;i++) {
    if (!ids[i]) continue
    sums[ids[i]]+=alpha[i]+peak[i]
    contacts[ids[i]]+=touch[i]
  }
  for (let id=1;id<count;id++) {
    const [x,y,bw,bh,area]=rows.subarray(id*5,id*5+5)
    if (!x || !y || x+bw===w || y+bh===h) continue
    if (area<.0005*w*h || area>.09*w*h || area<.35*bw*bh) continue
    keep[id]=contacts[id]>=.12*(bw+bh) && sums[id]>=440*area
  }
  const restore=candidate.data
  for (let i=0;i<alpha.length;i++) restore[i]=keep[ids[i]]
  if (keep.includes(1)) {
    const edge=cv.Mat.ones(7,7,cv.CV_8U)
    cv.dilate(candidate,candidate,edge)
    edge.delete()
  }
  const selected=candidate.data, support=region.data32F
  for (let i=0;i<alpha.length;i++) {
    // One scale can miss a dark lens or reflective surface seen clearly by the other.
    if (selected[i]) alpha[i]=Math.max(alpha[i],clamp((peak[i]-76)*2,255))
    else alpha[i]=alpha[i]*clamp((support[i]-.33)/.1)+.5
  }
  for (const mat of [candidate,adjacent,labels,stats,centers,near]) mat.delete()
}

function guided(gray,mask,k,eps,mix=1) {
  const blur = (x,out=x) => cv.blur(x,out,new cv.Size(k,k))
  const mi = new cv.Mat(), mp = new cv.Mat()
  const a = new cv.Mat(), variance = new cv.Mat()
  blur(gray,mi)
  blur(mask,mp)
  cv.multiply(gray,mask,a)
  cv.multiply(gray,gray,variance)
  blur(a)
  blur(variance)
  const A = a.data32F, V = variance.data32F, I = mi.data32F, P = mp.data32F
  for (let i=0; i<A.length; i++) {
    A[i] = (A[i]-I[i]*P[i])/(V[i]-I[i]*I[i]+eps)
    P[i] -= A[i]*I[i]
  }
  variance.delete()
  mi.delete()
  blur(a)
  blur(mp)
  const values = mask.data32F, coeff = a.data32F, offset = mp.data32F, luma = gray.data32F
  for (let i=0;i<values.length;i++) values[i]=values[i]*(1-mix)+mix*(coeff[i]*luma[i]+offset[i])
  a.delete()
  mp.delete()
}

function solidMask(image) {
  const w=image.cols,h=image.rows, rgb=image.data, border=[]
  for (let i=0;i<w;i++) border.push(i,w*(h-1)+i)
  for (let i=0;i<h;i++) border.push(w*i,w*i+w-1)
  const key=[0,1,2].map(c=>Uint8Array.from(border,i=>rgb[3*i+c]).sort()[w+h])
  if (Math.max(...key)-Math.min(...key)<32) return
  const distance=i=>Math.max(Math.abs(rgb[3*i]-key[0]),Math.abs(rgb[3*i+1]-key[1]),Math.abs(rgb[3*i+2]-key[2]))
  if (border.filter(i=>distance(i)<=5).length<border.length*.64) return
  const alpha=new Uint8Array(w*h)
  for (let i=0;i<alpha.length;i++) alpha[i]=clamp((distance(i)-5)*17,255)
  return alpha
}

function frame(alpha,w,h,flat) {
  const mask = new cv.Mat(h,w,cv.CV_8U), labels = new cv.Mat()
  const stats = new cv.Mat(), centers = new cv.Mat()
  const px = mask.data
  for (let i=0; i<px.length; i++) px[i] = alpha[i]>127
  const count = cv.connectedComponentsWithStats(mask,labels,stats,centers)
  let id = 1
  const rows = stats.data32S
  for (let i=2; i<count; i++) if (rows[5*i+4]>rows[5*id+4]) id=i
  const [x,y,width,height,area] = rows.slice(id*5,id*5+5)
  if (!area || area<w*h*.003 || Math.min(width,height)<12)
    throw Error('没找到清晰主体，请换一张头肩完整的单人照。')
  const cells = labels.data32S, keep=mask.data
  for (let i=0;i<keep.length;i++) keep[i]=cells[i]===id
  // Use a column histogram so even a large portrait needs only O(width) scratch space.
  function columns(start,end) {
    const bins=new Uint32Array(w)
    let total=0
    for (let j=y+Math.floor(start);j<y+Math.floor(end);j++) {
      for (let i=x;i<x+width;i++) if (keep[j*w+i]) { bins[i]++; total++ }
    }
    function at(rank) {
      for (let i=x;i<x+width;i++) if ((rank-=bins[i])<0) return i
      return x+width/2
    }
    return t=>{
      const v=t*(total-1), frac=v%1
      return at(Math.floor(v))*(1-frac)+at(Math.ceil(v))*frac
    }
  }
  let dx,center,scale
  if (flat) {
    dx=columns(.12*height,.48*height)(.5)
    center=.35*dx+.65*(x+width/2)
    scale=Math.min(866/width,1430/height)
  } else {
    const head=columns(0,Math.min(.28*width,.156*height))
    const span=Math.max(1,head(.998)-head(.002))
    dx=head(.5)
    const chest=columns(Math.min(1.85*span,.52*height),Math.min(2.55*span,.71*height))
    center=.53*chest(.5)+.47*dx
    scale=Math.min(1450/width,230/span)
  }
  const minimum=Math.max(982/w,1030/height)
  scale=Math.max(scale,minimum)
  let top=y===0?-2:153, angle=0
  if (!flat && y>0) {
    // Fit the arms where they meet the two ends of the sloped upper bezel.
    let left,right
    for (top of [153,210,265]) {
      left=columns(0,Math.min(height,(763-top)/scale))(.001)
      right=columns(0,Math.min(height,(663-top)/scale))(.999)
      if ((right-left)*scale<=788) break
    }
    scale=Math.max(minimum,Math.min(scale,788/Math.max(1,right-left)))
    center=Math.min(left+462/scale,Math.max(right-326/scale,center))
  }
  labels.delete()
  const kernel=cv.Mat.ones(9,9,cv.CV_8U)
  cv.dilate(mask,mask,kernel)
  const region=mask.data
  for (let i=0;i<alpha.length;i++) if (!region[i]) alpha[i]=0
  for (const mat of [mask,kernel,stats,centers]) mat.delete()
  center=Math.max(486/scale,Math.min(center,w-486/scale))
  if (!flat && y===0 && Math.abs(dx/w-.5)>.06) {
    const right=dx>w/2, c=Math.cos(.16), sn=Math.sin(.16)
    angle=right ? .16 : -.16
    top-=sn*.28*w*scale
    scale=Math.max(scale,(1170-top)/height)
    center=right?Math.min(dx,w-(465*c-980*sn)/scale):Math.max(dx,(480*c-720*sn)/scale)
  }
  return [y,dx,center,scale,top,angle]
}

function backdrop(rgb,[y,dx,center,scale]) {
  const w=rgb.cols, h=rgb.rows
  const z = Math.max(1080/w,1440/h,Math.min(scale*.93,1.76*1080/w))
  const left = clamp(center*z-540,w*z-1080), top = clamp((y+204/scale)*z-540,h*z-1440)
  const warp = cv.matFromArray(2,3,cv.CV_64F,[z,0,-left,0,z,-top])
  const src = new cv.Mat(), low = new cv.Mat(), bloom = new cv.Mat()
  cv.warpAffine(rgb,src,warp,new cv.Size(1080,1440))
  warp.delete()
  cv.resize(src,src,new cv.Size(180,240),0,0,cv.INTER_AREA)
  src.convertTo(src,cv.CV_32F)
  const mid=(dx*z-left)/6, p=src.data32F
  for (let j=0;j<240;j++) {
    const base=j*540, tint=[0,0,0]
    for (let i=0;i<78;i++) tint[i%3]+=(p[base+i]+p[base+462+i])/52
    for (let x=0;x<180;x++) {
      const f=.61*Math.exp(-((x-mid)**2+(j-88)**2)/2304)
      for (let c=0;c<3;c++) {
        const i=base+x*3+c
        p[i]+=(tint[c]-p[i])*f
      }
    }
  }
  cv.GaussianBlur(src,low,new cv.Size(0,0),11.6)
  cv.multiply(src,src,bloom)
  cv.GaussianBlur(bloom,bloom,new cv.Size(0,0),8)
  const l=low.data32F, b=bloom.data32F, dst=src.data32F, tint=[4,5,10]
  for (let i=0;i<dst.length;i++) dst[i]=l[i]*.465+Math.sqrt(b[i])*.321+tint[i%3]
  cv.resize(src,src,new cv.Size(1080,1440),0,0,cv.INTER_CUBIC)
  const out = new Uint8Array(1080*1440*3), result = src.data32F
  for (let i=0;i<out.length;i++) out[i]=clamp(result[i],255)
  for (const mat of [src,low,bloom]) mat.delete()
  return out
}

// Foreground colour decontamination along semi-transparent hair and clothing.
function cutout(pixels,alpha,w,h) {
  const cut=new Uint8Array(w*h*4)
  const den=new cv.Mat(h,w,cv.CV_32F), num=new cv.Mat(h,w,cv.CV_32F)
  const size=new cv.Size(33,33)
  const bg=den.data32F
  for (let i=0;i<alpha.length;i++) {
    bg[i]=alpha[i]<12
    cut[4*i+3]=alpha[i]
  }
  cv.blur(den,den,size)
  for (let c=0;c<3;c++) {
    const channel=num.data32F
    for (let i=0;i<alpha.length;i++) channel[i]=alpha[i]<12 ? pixels[i*3+c] : 0
    cv.blur(num,num,size)
    const d=den.data32F, n=num.data32F
    for (let i=0;i<alpha.length;i++) {
      const a=alpha[i]/255, v=pixels[3*i+c]
      const factor=Math.min((1-a)*.78/Math.max(.38,a),1.1)*clamp(d[i]*10)
      const spill=(v-n[i]/Math.max(.001,d[i]))*factor
      cut[4*i+c]=clamp(v+Math.max(-54,Math.min(54,spill)),255)
    }
  }
  den.delete()
  num.delete()
  return cut
}

onmessage=async ({data:{file,assets}})=>{
  try {
    status(3,'加载本机抠图模型')
    importScripts(assets.cv)
    self.cv=await self.cv
    const image=await decode(file)
    const w=image.cols, h=image.rows
    const keyed=solidMask(image)
    const alpha=keyed || await matte(image,await import(assets.runtime),assets)
    const subject=frame(alpha,w,h,!!keyed)
    status(33,'匹配构图与背景')
    const bg=backdrop(image,subject)
    const rgb=image.data.slice()
    image.delete()
    const cut=cutout(rgb,alpha,w,h)
    postMessage({w,h,subject,rgb,bg,cut},[rgb.buffer,bg.buffer,cut.buffer])
  } catch (error) {
    console.error(error)
    postMessage({error:error.message?.includes('单人照') || error.message?.includes('半身照')
      ? error.message : '无法处理照片，请检查网络后重试，或更换一张 JPG、PNG 或 WebP 照片。'})
  }
}
