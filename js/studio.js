const quad = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`

async function asset(name, format='text') {
  const res=await fetch(new URL('../'+name,import.meta.url))
  if (!res.ok) throw Error('资源下载失败，请检查网络并重试。')
  return res[format]()
}

const transpose=([a,b,c,d,e,f,g,h,i])=>[a,d,g,b,e,h,c,f,i]
function inverse([a,b,c,d,e,f,g,h,i]) {
  const r=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d]
  const det=a*r[0]+b*r[3]+c*r[6]
  return r.map(x=>x/det)
}

// One homography for both the OLED and the silhouette above its rim.
function mapping(row,{subject,w,h}) {
  const [y,dx,center,s]=subject
  const {plane,relax,lift}=row
  const top=y===0 ? -2 : 153
  const near=Math.min(5.46/(.958*s),w*.96/159.55)
  const x=Math.max(near*80,Math.min(dx,w-near*80))
  const m=inverse(plane.map((v,i)=>i<3 ? v*near+x*plane[6+i]
    : i<6 ? -v*near+(y+near*36.92)*plane[i+3] : v))
  const anchor=(m,i)=>m[i]*dx+m[i+1]*y+m[i+2]
  const div=anchor(m,6)
  const floating=[s,0,540-s*center,0,s,top-s*y,0,0,1]
  const t=m.map((v,i)=>v/div*(1-relax)+floating[i]*relax)
  const dy=anchor(m,3)/div*(1-lift)+top*lift-anchor(t,3)
  for (let i=3;i<6;i++) t[i]+=dy*t[i+3]
  return transpose(inverse(t).map((v,i)=>i<3 ? v/w : i<6 ? v/h : v))
}

async function lettering(date) {
  const img=await createImageBitmap(await asset('assets/lettering.png','blob'))
  const ctx=new OffscreenCanvas(512,144).getContext('2d')
  ctx.drawImage(img,0,0)
  img.close()
  const src=ctx.getImageData(0,0,512,144).data
  const out=new Uint8Array(512*144)
  for (let i=40*512;i<out.length;i++) out[i]=src[i*4]
  const centers=[17,44,71,99,121,140,169,191,212,239]
  centers.forEach((center,i)=>{
    const glyph=date[i]==='.' ? 10 : Number(date[i])
    for (let y=0;y<40;y++) for (let x=0;x<28;x++) {
      const j=y*512+center-14+x
      out[j]=Math.max(out[j],src[(y*512+glyph*28+x)*4])
    }
  })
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

export async function createStudio(photo,date,quality) {
  const canvas=new OffscreenCanvas(1080,1440)
  const gl=canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false,
    preserveDrawingBuffer:true,powerPreference:'high-performance'})
  if (!gl) throw Error('无法启动 WebGL 2，请在支持硬件加速的浏览器中打开。')
  const [timeline,model,letters,vertex,frag,composition,liquid,resize,pack]=await Promise.all([
    asset('assets/timeline.json','json'),asset('assets/phone.glb','arrayBuffer'),lettering(date),
    ...['phone.vert','phone.frag','composite.frag','glass.frag','resize.frag','i420.frag'].map(f=>asset('shaders/'+f))
  ])
  const mesh=phoneMesh(gl,model)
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
      use(){gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,w,h)},
      drop(){gl.deleteFramebuffer(fbo);gl.deleteTexture(tex);if(z)gl.deleteRenderbuffer(z)}
    }
  }
  texture(0,photo.w,photo.h,photo.rgb,gl.RGB)
  texture(1,photo.w,photo.h,photo.cut)
  texture(2,1080,1440,photo.bg,gl.RGB)
  texture(3,512,144,letters,gl.RED)
  photo.rgb=photo.cut=photo.bg=null
  if (gl.getError()!==gl.NO_ERROR) throw Error('照片超出显卡可用容量，请换用尺寸小一些的照片。')
  let body, phone, lite=quality==='lite'
  function setup() {
    const factor=lite?1:2
    body=target(4,1080*factor,1440*factor,true)
    const shader=lite?frag.replace('300 es','300 es\n#define LIGHT'):frag
    phone=program(gl,vertex,shader,{picture:0})
    gl.uniform3f(phone.u.view,0,0,1)
    gl.uniform2f(phone.u.resolution,1080*factor,1440*factor)
  }
  function drawBody(r,src) {
    body.use()
    phone.use()
    gl.clearColor(0,0,0,0)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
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
    drawBody(r,mapping(r,photo))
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
  const glass=program(gl,quad,liquid,{scene:5,letters:3})
  const down=program(gl,quad,resize,{src:6})
  const yuv=program(gl,quad,pack,{src:lite?6:8})
  function render(i) {
    const r=timeline[i], src=mapping(r,photo)
    drawBody(r,src)
    scene.use()
    comp.use()
    gl.uniformMatrix3fv(comp.u.toPhone,false,transpose(r.plane))
    gl.uniformMatrix3fv(comp.u.toImage,false,src)
    gl.uniform1f(comp.u.lifted,r.lifted)
    gl.drawArrays(gl.TRIANGLES,0,3)
    final.use()
    glass.use()
    gl.uniform1f(glass.u.time,r.time)
    gl.uniform3fv(glass.u.shape,r.shape)
    gl.uniform4fv(glass.u.lobe,r.lobe)
    gl.drawArrays(gl.TRIANGLES,0,3)
    if (!lite) {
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
  function cover(i=108,type='image/jpeg') {
    render(i)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null)
    gl.blitFramebuffer(0,0,1080,1440,0,0,1080,1440,gl.COLOR_BUFFER_BIT,gl.NEAREST)
    return canvas.convertToBlob({type,quality:.98})
  }
  return {frame,cover,lite}
}
