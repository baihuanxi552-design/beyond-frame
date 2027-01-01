const quad = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`

const transpose=([a,b,c,d,e,f,g,h,i])=>[a,d,g,b,e,h,c,f,i]
function inverse([a,b,c,d,e,f,g,h,i]) {
  const r=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d]
  const det=a*r[0]+b*r[3]+c*r[6]
  return r.map(x=>x/det)
}

// OLED dimensions, shader finish offset, default title width and badge.
const phones={
  k100:{length:159.55,width:74,offset:0,title:462,brand:0},
  k70:{length:155.65,width:70.25,offset:4,title:256,brand:0},
  mi17:{length:159.2,width:73.25,offset:5,title:298,brand:1},
  leica:{length:159.2,width:73.25,offset:9,title:426,brand:2},
  meizu:{length:147.68,width:73.84,offset:12,title:292,brand:3}
}

// One homography for both the OLED and the silhouette above its rim.
function mapping(row,{subject,w,h},{x:panX,y:panY,zoom,tilt,model}) {
  const [y,dx,center,scale,start,angle]=subject
  const {plane,relax,lift}=row
  const z=zoom/100, s=scale*z
  const top=680+(start-680)*z+panY
  const a=angle+tilt*Math.PI/180, c=Math.cos(a), sn=Math.sin(a)
  const {length,width}=phones[model],half=Math.ceil(length/2),up=model==='k70'?35.04:width/2-.08
  const near=Math.min(5.46/(.958*s),w*.96/length)
  const x=Math.max(near*half,Math.min(dx,w-near*half))
  const m=inverse(plane.map((v,i)=>i<3 ? v*near+x*plane[6+i]
    : i<6 ? -v*near+(y+near*up)*plane[i+3] : v))
  const anchor=(m,i)=>m[i]*dx+m[i+1]*y+m[i+2]
  const div=anchor(m,6)
  const floating=[c*s,sn*s,540+panX-s*(c*center+sn*y),-sn*s,c*s,top+s*(sn*dx-c*y),0,0,1]
  const t=m.map((v,i)=>v/div*(1-relax)+floating[i]*relax)
  const dy=anchor(m,3)/div*(1-lift)+top*lift-anchor(t,3)
  for (let i=3;i<6;i++) t[i]+=dy*t[i+3]
  return transpose(inverse(t).map((v,i)=>i<3 ? v/w : i<6 ? v/h : v))
}

async function lettering(date,assets) {
  const ctx=new OffscreenCanvas(512,144).getContext('2d',{willReadFrequently:true})
  async function pixels(source) {
    const img=await createImageBitmap(source)
    ctx.drawImage(img,0,0)
    img.close()
    return ctx.getImageData(0,0,512,144).data
  }
  const src=await pixels(assets.lettering)
  const out=new Uint8Array(512*144)
  for (let i=40*512;i<out.length;i++) out[i]=src[i*4]
  // Save the REDMI glyph outside the editable subtitle strip.
  for (let y=88;y<118;y++) out.set(out.subarray(y*512+76,y*512+156),y*512+300)
  const centers=[17,44,71,99,121,140,169,191,212,239]
  centers.forEach((center,i)=>{
    const glyph=date[i]==='.' ? 10 : Number(date[i])
    for (let y=0;y<40;y++) for (let x=0;x<28;x++) {
      const j=y*512+center-14+x
      out[j]=Math.max(out[j],src[(y*512+glyph*28+x)*4])
    }
  })
  // Keep the original K and 0, and use the 7 from the same atlas as the date.
  const k70=out.slice()
  for (let y=42;y<84;y++) {
    const row=y*512
    k70.fill(0,row+192,row+219)
    k70.fill(0,row+243,row+512)
    if (y>=47 && y<81) for (let x=195;x<217;x++) k70[row+x]=src[((y-44)*512+x+4)*4]
  }
  const mi=await pixels(assets.miLetters)
  const mz=await pixels(assets.meizuLetters)
  function branded(data,row,x) {
    const atlas=out.slice()
    for (let i=0;i<42*512;i++) atlas[42*512+i]=data[(row*512+i)*4]
    for (let y=0;y<52;y++) for (let j=0;j<80;j++)
      atlas[(88+y)*512+300+j]=data[((84+y)*512+x+j)*4]
    return atlas
  }
  return {k100:out,k70,mi17:branded(mi,0,0),leica:branded(mi,42,90),meizu:branded(mz,0,0)}
}

function customLetters(atlas,{title,subtitle}) {
  const out=atlas.slice()
  const ctx=new OffscreenCanvas(512,144).getContext('2d',{willReadFrequently:true})
  function line(value,y,width,height,size) {
    if (!value) return
    ctx.font='500 '+size+'px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    ctx.fillStyle='white'
    ctx.textBaseline='middle'
    ctx.fillText(value,1,y+height/2,width-2)
    const pixels=ctx.getImageData(0,y,width,height).data
    for(let i=0;i<width*height;i++) out[(y+Math.floor(i/width))*512+i%width]=pixels[i*4+3]
  }
  line(title,42,462,42,35)
  line(subtitle,88,256,30,23)
  return out
}

// The bundled GLB has static meshes, float positions and normals, and uint32 indices.
function phoneMesh(gl,buf) {
  const len=new DataView(buf).getUint32(12,true)
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len)))
  function read(i) {
    const a=doc.accessors[i], off=28+len+doc.bufferViews[a.bufferView].byteOffset
    return a.type==='VEC3' ? new Float32Array(buf,off,a.count*3) : new Uint32Array(buf,off,a.count)
  }
  const parts=doc.meshes.flatMap(m=>m.primitives)
  const count=key=>parts.reduce((sum,p)=>sum+doc.accessors[key(p)].count,0)
  const data=new Float32Array(count(p=>p.attributes.POSITION)*10)
  const indices=new Uint32Array(count(p=>p.indices))
  let offset=0, index=0
  for (const part of parts) {
    const {material,attributes}=part
    const tint=doc.materials[material].pbrMetallicRoughness.baseColorFactor.map(v=>v**(1/2.2))
    const pos=read(attributes.POSITION), nrm=read(attributes.NORMAL)
    for (const n of read(part.indices)) indices[index++]=offset+n
    for (let i=0;i<pos.length;i+=3) {
      for (let j=0;j<3;j++) {
        data[offset*10+j]=pos[i+j]*1000
        data[offset*10+j+3]=nrm[i+j]
        data[offset*10+j+6]=tint[j]
      }
      data[offset++*10+9]=material
    }
  }
  const vao=gl.createVertexArray()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
  for (let i=0;i<4;i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,12*i)
  }
  gl.bindVertexArray(null)
  return {vao,count:indices.length}
}

function program(gl,vs,fs,units) {
  const p=gl.createProgram()
  for (const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader=gl.createShader(type)
    gl.shaderSource(shader,src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(p,shader)
    gl.deleteShader(shader)
  }
  ;['position','normal','base','sid'].forEach((k,i)=>gl.bindAttribLocation(p,i,k))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  gl.useProgram(p)
  const u={}
  for (let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++) {
    const {name}=gl.getActiveUniform(p,i)
    u[name]=gl.getUniformLocation(p,name)
  }
  for (const [key,unit] of Object.entries(units)) gl.uniform1i(u[key],unit)
  return {use:()=>gl.useProgram(p),u}
}

export async function createStudio(photo,date,quality,assets,settings) {
  const canvas=new OffscreenCanvas(1080,1440)
  const gl=canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false,
    preserveDrawingBuffer:true,powerPreference:'high-performance'})
  if (!gl) throw Error('无法启动 WebGL 2，请在支持硬件加速的浏览器中打开。')
  const [timeline,letters,vertex,frag,composition,liquid,resize,pack]=await Promise.all([
    assets.timeline.text().then(JSON.parse),lettering(date,assets),
    ...['vertex','frag','composition','liquid','resize','pack'].map(f=>assets[f].text())
  ])
  // Upload only the selected handset and retain its VAO for repeat switches.
  const meshes={}
  async function handset({model,finish}) {
    const id=model==='k100'?'phone':model==='leica' && finish.leica===2?'silver':model
    return meshes[id]??=phoneMesh(gl,await assets[id].arrayBuffer())
  }
  let mesh=await handset(settings)
  const ext=gl.getExtension('EXT_texture_filter_anisotropic')
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  gl.disable(gl.DITHER)
  function texture(unit,w,h,data=null,format=gl.RGBA) {
    const tex=gl.createTexture()
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(gl.TEXTURE_2D,tex)
    gl.texImage2D(gl.TEXTURE_2D,0,format===gl.RED?gl.R8:format,w,h,0,format,gl.UNSIGNED_BYTE,data)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,data?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR)
    if (data) {
      gl.generateMipmap(gl.TEXTURE_2D)
      if (ext) gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    }
    return tex
  }
  function target(unit,w,h,depth=false) {
    const tex=texture(unit,w,h)
    const fbo=gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0)
    let z
    if (depth) {
      z=gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER,z)
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z)
    }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error('显存不足，请选择轻量画质并关闭其他应用。')
    return {
      w,h,
      bind(){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex)},
      use(){gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,w,h)},
      drop(){gl.deleteFramebuffer(fbo);gl.deleteTexture(tex);if(z)gl.deleteRenderbuffer(z)}
    }
  }
  texture(0,photo.w,photo.h,photo.rgb,gl.RGB)
  texture(1,photo.w,photo.h,photo.cut)
  texture(2,1080,1440,photo.bg,gl.RGB)
  const atlas=texture(3,512,144,letters[settings.model],gl.RED)
  const badge=texture(10,1,1,new Uint8Array(4))
  photo.rgb=photo.cut=photo.bg=null
  if (gl.getError()!==gl.NO_ERROR) throw Error('照片超出显卡可用容量，请换用尺寸小一些的照片。')
  let body, phone, smallBody, smallScene, lite=quality==='lite'
  function setup() {
    const factor=lite?1:2
    body=target(4,1080*factor,1440*factor,true)
    const shader=lite?frag.replace('300 es','300 es\n#define LIGHT'):frag
    phone=program(gl,vertex,shader,{picture:0,backdrop:2})
    gl.uniform3f(phone.u.view,0,0,1)
  }
  function drawBody(r,src,surface=body) {
    surface.use()
    surface.bind()
    phone.use()
    gl.uniform2f(phone.u.resolution,surface.w,surface.h)
    gl.clearColor(0,0,0,0)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.uniform1i(phone.u.finish,phones[settings.model].offset+settings.finish[settings.model])
    gl.uniformMatrix3fv(phone.u.rotation,false,r.rotation)
    gl.uniformMatrix3fv(phone.u.toImage,false,src)
    gl.uniform3fv(phone.u.placement,r.placement)
    gl.bindVertexArray(mesh.vao)
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0)
    gl.bindVertexArray(null)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.DEPTH_TEST)
  }
  function timed(i) {
    const r=timeline[i], t=performance.now()
    drawBody(r,mapping(r,photo,settings))
    gl.readPixels(540,720,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
    return performance.now()-t
  }
  setup()
  if (quality==='auto') {
    timed(0)
    const median=[timed(12),timed(34),timed(50)].sort((a,b)=>a-b)[1]
    if (median>45) {
      lite=true
      body.drop()
      setup()
    }
  }
  const w=lite?1080:2160, h=lite?1440:2880
  const scene=target(5,w,h)
  const final=target(6,w,h)
  const half=lite?null:target(7,1080,h)
  const full=lite?null:target(8,1080,1440)
  const packed=target(9,270,2160)
  const comp=program(gl,quad,composition,{frame:4,subject:1,bg:2})
  const glass=program(gl,quad,liquid,{scene:5,letters:3,logo:10,album:0})
  const down=program(gl,quad,resize,{src:6})
  const yuv=program(gl,quad,pack,{src:lite?6:8})
  let lastTitle,lastSubtitle,lastModel,lastLogo
  async function update(options) {
    settings=options
    const {title,subtitle,logo,logoId,model}=options
    mesh=await handset(options)
    if (lastTitle!==title || lastSubtitle!==subtitle || lastModel!==model) {
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D,atlas)
      const pixels=title||subtitle?customLetters(letters[model],options):letters[model]
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,512,144,gl.RED,gl.UNSIGNED_BYTE,pixels)
      gl.generateMipmap(gl.TEXTURE_2D)
      lastTitle=title
      lastSubtitle=subtitle
      lastModel=model
    }
    if (logo && lastLogo!==logoId) {
      const image=await createImageBitmap(logo)
      gl.activeTexture(gl.TEXTURE10)
      gl.bindTexture(gl.TEXTURE_2D,badge)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
      gl.generateMipmap(gl.TEXTURE_2D)
      image.close()
      lastLogo=logoId
    }
    comp.use()
    gl.uniform1i(comp.u.instant,options.instant)
    glass.use()
    gl.uniform1f(glass.u.frost,options.material==='frost'?options.frost/100:0)
    gl.uniform1f(glass.u.textWidth,title?462:phones[model].title)
    gl.uniform1i(glass.u.brand,phones[model].brand)
    gl.uniform1i(glass.u.hasLogo,!!logo)
    gl.uniform1i(glass.u.customSub,!!subtitle)
    gl.uniform4f(glass.u.layoutBox,options.size/100,options.width/100,options.left/100,options.down/100)
    gl.uniform4f(glass.u.optics,options.blur/100,options.bend/100,options.light/100,options.fringe/100)
    gl.uniform1i(glass.u.clearGlass,options.material==='clear')
    gl.uniform1i(glass.u.style,options.style)
    gl.uniform2f(glass.u.snow,options.snow?options.density/100:0,options.speed/100)
  }
  await update(settings)
  function drawScene(i,quick) {
    if (quick && !smallBody) {
      smallBody=target(4,540,720,true)
      smallScene=target(5,540,720)
    }
    const r=timeline[i], src=mapping(r,photo,settings)
    drawBody(r,src,quick?smallBody:body)
    const surface=quick?smallScene:scene
    surface.use()
    surface.bind()
    comp.use()
    // Fit the spill mask to each screen's rounded rim.
    const {length,width}=phones[settings.model]
    const plane=settings.model==='k100'?r.plane:r.plane.map((v,j)=>v*(j<3?159.55/length:j<6?74/width:1))
    gl.uniformMatrix3fv(comp.u.toPhone,false,transpose(plane))
    gl.uniformMatrix3fv(comp.u.toImage,false,src)
    gl.uniform1f(comp.u.lifted,r.lifted)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
  // Only these controls change the photo and phone beneath the glass.
  let sceneKey,previous
  function render(i,quick=false) {
    const {model,finish,x,y,zoom,tilt,instant}=settings
    const key=[i,model,finish[model],x,y,zoom,tilt,instant,quick].join()
    if (key!==sceneKey) drawScene(i,quick)
    // Redraw both the old and new capsule, including its shadow and filter taps.
    // Snow covers the entire frame, including the first frame after disabling it.
    const local=!quick && key===sceneKey && !previous.snow && !settings.snow
    if (local) {
      const a=163-1440*previous.down/100, b=163-1440*settings.down/100
      const bottom=Math.floor(Math.min(a,b))-200, top=Math.ceil(Math.max(a,b))+200
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(0,bottom*h/1440,w,(top-bottom)*h/1440)
    }
    sceneKey=key
    previous=settings
    final.use()
    if (quick) gl.viewport(0,0,540,720)
    glass.use()
    const tag=settings.style===1 || settings.style===4?timeline[104]:settings.style===2?timeline[18]:timeline[i]
    gl.uniform1f(glass.u.time,tag.time)
    gl.uniform1f(glass.u.seconds,(i===108?94:i)/30)
    const t=settings.title || settings.style===4?0:Math.max(0,Math.min(1,(tag.time-69)/11))
    const inset=(462-phones[model].title)*.5*t*t*(3-2*t)
    gl.uniform3f(glass.u.shape,tag.shape[0]+inset,tag.shape[1]-inset,tag.shape[2])
    gl.uniform4fv(glass.u.lobe,tag.lobe)
    gl.drawArrays(gl.TRIANGLES,0,3)
    if (local) gl.disable(gl.SCISSOR_TEST)
    if (!lite && !quick) {
      down.use()
      half.use()
      gl.uniform1i(down.u.src,6)
      gl.uniform2f(down.u.stepUV,1/w,0)
      gl.drawArrays(gl.TRIANGLES,0,3)
      full.use()
      gl.uniform1i(down.u.src,7)
      gl.uniform2f(down.u.stepUV,0,1/h)
      gl.drawArrays(gl.TRIANGLES,0,3)
    }
    if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw Error('渲染中断，请关闭其他应用后用轻量画质重试。')
  }
  const buffer=new Uint8Array(1080*1440*3/2)
  function frame(i) {
    render(i)
    packed.use()
    yuv.use()
    gl.drawArrays(gl.TRIANGLES,0,3)
    gl.readPixels(0,0,270,2160,gl.RGBA,gl.UNSIGNED_BYTE,buffer)
    return buffer
  }
  function paint(i,quick=false) {
    render(i,quick)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null)
    gl.blitFramebuffer(0,0,quick?540:1080,quick?720:1440,0,0,1080,1440,gl.COLOR_BUFFER_BIT,quick?gl.LINEAR:gl.NEAREST)
  }
  function cover() {
    paint(108)
    return canvas.convertToBlob({type:'image/jpeg',quality:.98})
  }
  function preview(i,quick) {
    paint(i,quick)
    return canvas.transferToImageBitmap()
  }
  return {frame,cover,lite,update,preview}
}
