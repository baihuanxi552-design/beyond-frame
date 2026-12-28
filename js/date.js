// Keep the camera's calendar date, including when the XMP timestamp has a zone.
function calendar(value) {
  const m=value?.match(/^((?:19|20)\d{2})[:.-]?(\d{2})[:.-]?(\d{2})(?!\d)/)
  if (!m) return
  const [,y,month,day]=m, check=new Date(+y,month-1,+day)
  if (check.getFullYear()===+y && check.getMonth()===+month-1 && check.getDate()===+day)
    return [y,month,day].join('.')
}

const text=bytes=>new TextDecoder().decode(bytes)
function exif(bytes) {
  if (text(bytes.subarray(0,6))==='Exif\0\0') bytes=bytes.subarray(6)
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const le=v.getUint16(0)===0x4949
  const u16=p=>v.getUint16(p,le), u32=p=>v.getUint32(p,le)
  if (u16(2)!==42) return
  function field(dir,tag) {
    const end=dir+2+12*u16(dir)
    if (end>bytes.length) return
    for (let i=dir+2;i<end;i+=12) {
      if (u16(i)!==tag) continue
      const p=u32(i+8)
      if (tag===0x8769) return p
      if (u16(i+2)===2 && u32(i+4)>=10) return calendar(text(bytes.subarray(p,p+10)))
    }
  }
  const root=u32(4), info=field(root,0x8769) || root
  return field(info,0x9003) || field(info,0x9004)
}

async function metadata(file) {
  // Follow image segments only. Skip pixel data and the video tail of a Motion Photo.
  const bytes=async (at,n)=>new Uint8Array(await file.slice(at,at+n).arrayBuffer())
  const head=await bytes(0,12)
  const jpeg=head[0]===255 && head[1]===216
  const png=head[0]===137 && text(head.subarray(1,4))==='PNG'
  const webp=text(head.subarray(8,12))==='WEBP'
  if (!jpeg && !png && !webp) return
  let p=jpeg?2:png?8:12,xmp
  while (p+8<=file.size) {
    const h=await bytes(p,8), v=new DataView(h.buffer)
    if (jpeg && (h[0]!==255 || h[1]===218 || h[1]===217)) break
    const tag=jpeg?h[1]:text(png?h.subarray(4):h.subarray(0,4))
    const size=jpeg?v.getUint16(2)-2:v.getUint32(png?0:4,webp)
    if (size<0 || tag==='IEND') break
    if ([225,'eXIf','EXIF','XMP ','iTXt','tEXt'].includes(tag) && size<=1048576) {
      const block=await bytes(p+(jpeg?4:8),size)
      if (tag==='EXIF' || tag==='eXIf' || text(block.subarray(0,6))==='Exif\0\0') {
        try {
          const date=exif(block)
          if (date) return date
        } catch { /* Broken TIFF offsets must not prevent rendering. */ }
      } else {
        const m=text(block).match(/(?:exif:DateTimeOriginal|photoshop:DateCreated|xmp:CreateDate)(?:\s*=\s*["']|>\s*)(\d{4}[-:]\d\d[-:]\d\d)/i)
        xmp ||= calendar(m?.[1])
      }
    }
    p+=size+(jpeg?4:png?12:8+size%2)
  }
  return xmp
}

export async function photoDate(file) {
  const taken=await metadata(file).catch(()=>null)
  if (taken) return {value:taken,source:'拍摄日期'}
  const base=file.name.replace(/^越框实况_/,'').replace(/^(?:MVIMG|IMG|PXL|DSC|PHOTO)[_-]?/i,'')
  const named=calendar(base)
  return named ? {value:named,source:'文件名日期'} : {source:'制作当天'}
}
