const $=id=>document.getElementById(id)
const dialog=$('workbench'), canvas=$('preview'), frame=$('frame')
const ctx=canvas.getContext('2d',{alpha:false})
const pose={x:0,y:0,zoom:100,tilt:0}
export const defaults={...pose,model:'k100',finish:{k100:0,k70:0,mi17:0,leica:0,meizu:0},style:0,material:'live',instant:false,frost:65,size:100,width:100,left:0,down:0,
  blur:100,bend:100,fringe:0,light:100,snow:false,density:60,speed:100,
  title:'',subtitle:'',logo:null,logoId:0}
const phones={k100:'REDMI K100 Pro Max',k70:'REDMI K70',mi17:'Xiaomi 17 Ultra',leica:'Xiaomi 17 Ultra 徕卡版',meizu:'魅族 16th Plus'}
const colors={k100:['流金白','黑色','赤霞珠红','追风蓝'],k70:['墨羽黑'],
  mi17:['星空绿','冷烟紫','白色','黑色'],leica:['黑色','米白色','黑银色'],meizu:['远山白','静夜黑','极光蓝']}
export const finishLabel=({model,finish})=>({k100:'',k70:'K70 ',mi17:'17 Ultra ',leica:'17 Ultra 徕卡版 ',meizu:'魅族 16th Plus '})[model]+colors[model][finish[model]]
function radio(group,value,label) {
  return `<label><input type="radio" name="${group.id}" value="${value}"><span>${label}</span></label>`
}
for (const group of document.querySelectorAll('.model')) {
  group.innerHTML='<strong>机型</strong><div class="segments">'+
    Object.keys(phones).map(id=>radio(group,id,phones[id])).join('')+'</div>'
}
export function syncPhone(model,finish,settings) {
  const id=settings.model
  model.querySelector(`input[value="${id}"]`).checked=true
  if (finish.dataset.model!==id) {
    finish.dataset.model=id
    finish.innerHTML=colors[id].map((name,i)=>radio(finish,i,name)).join('')
  }
  finish.elements[settings.finish[id]].checked=true
}
const sliders=[...$('panes').querySelectorAll('input[type=range]')]
const tabs=[...dialog.querySelectorAll('[data-pane]')]
let draft,send,finish,index,waiting,dirty,started,animation,settle,logoTicket=0
const pointers=new Map()
const bound=(n,min,max)=>Math.min(max,Math.max(min,n))

function pane(id) {
  for (const button of tabs) {
    const active=button.dataset.pane===id
    button.setAttribute('aria-pressed',active)
    $(button.dataset.pane).hidden=!active
  }
}
function sync() {
  // Keep the entire pill and both ends of its animation inside the canvas.
  const maxWidth=Math.min(130,Math.floor((53200/draft.size-80)/3.15))
  $('width').max=maxWidth
  draft.width=Math.min(draft.width,maxWidth)
  for (const control of sliders) {
    const key=control.id
    control.value=draft[key]
    const unit=key==='tilt'?'°':key==='x'||key==='y'?' px':'%'
    control.nextElementSibling.textContent=control.value+unit
  }
  syncPhone($('draftModel'),$('draftFinish'),draft)
  $('title').placeholder=phones[draft.model]
  $('instant').checked=draft.instant
  $('frostRow').hidden=draft.material!=='frost'
  $('snow').checked=draft.snow
  $('density').disabled=$('speed').disabled=!draft.snow
  for (const k of ['material','style','title','subtitle']) {
    if ($(k).value!==String(draft[k])) $(k).value=draft[k]
  }
  $('contentNote').textContent=['融合动画在片尾显示文字和 Logo。留空沿用默认文字。','文字和 Logo 将始终显示。',
    '日期胶囊仅显示日期。请选择融合动画或 Logo 胶囊以显示文字。','已隐藏胶囊，请在「胶囊」中切换样式。',
    '照片会随唱片旋转，也可导入 Logo 替换盘心。音柱跟随动画律动，导出无声。'][draft.style]
}
function displayLogo() {
  const box=$('logoSample')
  box.dataset.model=draft.model
  box.textContent=draft.model==='mi17'?'mi':draft.model==='leica'?'Leica':draft.model==='meizu'?'MEIZU':'REDMI'
  if (!draft.logo) return
  const img=new Image()
  img.alt='自定义 Logo'
  img.onload=img.onerror=()=>URL.revokeObjectURL(img.src)
  img.src=URL.createObjectURL(draft.logo)
  box.replaceChildren(img)
}
function repaint() {
  if (waiting) {dirty=true;return}
  waiting=true
  dirty=false
  send(draft,index,!!(started || settle))
}
// Render moving geometry cheaply, then restore the exact frame when input stops.
function moving() {
  if (!started) {
    clearTimeout(settle)
    settle=setTimeout(()=>{settle=0;repaint()},140)
  }
  repaint()
}
function seek(n) {
  index=n
  $('front').setAttribute('aria-pressed',n===108)
  $('end').setAttribute('aria-pressed',n===107)
  frame.value=n===108?94:n
}
function stop() {
  cancelAnimationFrame(animation)
  clearTimeout(settle)
  settle=0
  started=0
  $('watch').setAttribute('aria-label','播放动画')
  $('watch').querySelector('use').setAttribute('href','#play-icon')
}
function jump(n) {
  stop()
  seek(n)
  repaint()
}
function tick(now) {
  const n=Math.min(107,Math.max(0,Math.floor((now-started)*.03)))
  if (n===107) {jump(107);return}
  if (index!==n) {seek(n);repaint()}
  animation=requestAnimationFrame(tick)
}
$('watch').onclick=()=>{
  if (started) {jump(index);return}
  stop()
  started=performance.now()-(index>=107?0:index*1000/30)
  $('watch').setAttribute('aria-label','暂停动画')
  $('watch').querySelector('use').setAttribute('href','#pause-icon')
  animation=requestAnimationFrame(tick)
}
frame.oninput=()=>{stop();seek(+frame.value);moving()}
$('front').onclick=()=>jump(108)
$('end').onclick=()=>jump(107)
for (const tab of tabs) tab.onclick=()=>{
  pane(tab.dataset.pane)
  if (started) return
  if (tab.dataset.pane==='wording') jump(107)
  else if (tab.dataset.pane==='handset') jump(12)
  else if (tab.dataset.pane==='placement') jump(108)
}
$('panes').oninput=({target:t})=>{
  if (t.id==='logoFile') return
  if (t.name==='draftModel' || t.name==='draftFinish') {
    if (t.name==='draftModel') {
      draft.model=t.value
      if (!draft.logo) displayLogo()
    } else draft.finish={...draft.finish,[draft.model]:Number(t.value)}
    sync()
    if (!started) seek(12)
    repaint()
    return
  }
  draft[t.id]=t.type==='checkbox'?t.checked:t.type==='range'||t.id==='style'?Number(t.value):t.value
  sync()
  if (['zoom','x','y','tilt'].includes(t.id)) previewPose()
  else if (['title','subtitle'].includes(t.id)) previewContent()
  else repaint()
}
function previewPose() {
  if (!started && index<55) seek(108)
  moving()
}
function previewContent() {
  // The cover and early frames of the fusion style show the date.
  if (!started && draft.style===0 && (index===108 || index<94)) seek(107)
  repaint()
}
$('autoFit').onclick=()=>{Object.assign(draft,pose);sync();previewPose()}
$('restore').onclick=()=>{
  logoTicket++
  draft={...defaults}
  sync()
  displayLogo()
  jump($('handset').hidden?108:12)
}
$('pickLogo').onclick=()=>$('logoFile').click()
$('clearLogo').onclick=()=>{
  draft.logo=null
  draft.logoId=++logoTicket
  displayLogo()
  previewContent()
}
$('logoFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if (!file) return
  const ticket=++logoTicket
  $('apply').disabled=$('applyMake').disabled=true
  try {
    const bitmap=await createImageBitmap(file)
    const tile=document.createElement('canvas')
    tile.width=tile.height=256
    const k=256/Math.max(bitmap.width,bitmap.height)
    const w=bitmap.width*k,h=bitmap.height*k
    tile.getContext('2d').drawImage(bitmap,(256-w)/2,(256-h)/2,w,h)
    bitmap.close()
    const logo=await new Promise(resolve=>tile.toBlob(resolve))
    if (ticket!==logoTicket) return
    draft.logo=logo
    draft.logoId=ticket
    displayLogo()
    sync()
    previewContent()
  } catch {
    if (ticket===logoTicket) $('contentNote').textContent='无法读取 Logo，请选用 PNG、JPG 或 WebP。'
  } finally {
    if (dialog.open) $('apply').disabled=$('applyMake').disabled=!$('loadingDraft').hidden
  }
}

function gesture() {
  const [a,b=a]=pointers.values()
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}
}
function move(a,b,factor) {
  const zoom=bound(Math.round(draft.zoom*factor),60,230)
  const k=zoom/draft.zoom
  draft.x=bound(Math.round(b.x-(a.x-draft.x)*k),-540,540)
  draft.y=bound(Math.round(b.y-(a.y-draft.y)*k),-720,720)
  draft.zoom=zoom
  sync()
  previewPose()
}
function point(e) {
  const r=canvas.getBoundingClientRect()
  const x=(e.clientX-r.left)*1080/r.width-540,y=(e.clientY-r.top)*1440/r.height
  return draft.instant?{x:x/.75,y:(y-80)/.75-680}:{x,y:y-680}
}
canvas.onpointerdown=e=>{
  if (e.button!==0 || pointers.size>=2) return
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,point(e))
}
canvas.onpointermove=e=>{
  if (!pointers.has(e.pointerId)) return
  const a=gesture()
  pointers.set(e.pointerId,point(e))
  const b=gesture()
  move(a,b,a.d>1?b.d/a.d:1)
}
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pointers.delete(e.pointerId)
canvas.onwheel=e=>{
  e.preventDefault()
  const p=point(e)
  move(p,p,Math.exp(-e.deltaY*.0015))
}
canvas.onkeydown=e=>{
  const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
  if (!step) return
  e.preventDefault()
  const n=e.shiftKey?20:4
  move({x:0,y:0},{x:step[0]*n,y:step[1]*n},1)
}

function close(save,make=false) {
  stop()
  pointers.clear()
  logoTicket++
  dialog.close()
  finish(save?draft:null,make)
}
dialog.oncancel=e=>{e.preventDefault();close(false)}
$('dismiss').onclick=()=>close(false)
$('apply').onclick=()=>close(true)
$('applyMake').onclick=()=>close(true,true)
export function openEditor(settings,date,redraw,done) {
  draft={...settings}
  send=redraw
  finish=done
  waiting=true
  dirty=false
  seek(108)
  pane('placement')
  sync()
  displayLogo()
  $('dateLabel').textContent=date
  $('loadingDraft').hidden=false
  $('loadingDraft').textContent='准备预览…'
  $('apply').disabled=$('applyMake').disabled=true
  ctx.clearRect(0,0,1080,1440)
  dialog.showModal()
  dialog.scrollTop=0
}
export function showDraft(bitmap) {
  ctx.drawImage(bitmap,0,0)
  bitmap.close()
  $('loadingDraft').hidden=true
  $('apply').disabled=$('applyMake').disabled=false
  waiting=false
  if (dirty) repaint()
}
export function discardEditor() {
  if (dialog.open) close(false)
}
