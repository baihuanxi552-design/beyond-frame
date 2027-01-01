import {photoDate} from './date.js?v=3'
import {defaults,syncPhone,finishLabel,openEditor,showDraft,discardEditor} from './editor.js?v=9'

const $=id=>document.getElementById(id)
const movie=$('movie'), poster=$('poster'), player=$('player'), scrub=$('scrub')
let file,worker,thumb,result,mode,ready,loading,job=0
let settings={...defaults}, dateInfo, pendingDate
syncPhone($('model'),$('finish'),settings)
const editing=()=>$('workbench').open
function dateText() {
  const now=new Date()
  return dateInfo?.value || [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('.')
}
const saves=new Map()
const quality=()=>document.querySelector('input[name=quality]:checked').value
const hints={auto:'根据设备性能自动选择画质',full:'两倍宽高采样，保留完整金属反光',lite:'简化金属反光，降低显存占用'}

function position(t) {
  scrub.value=t
  scrub.style.setProperty('--played',100*t/3.6+'%')
  $('time').textContent=t.toFixed(1)+' / 3.6 s'
}
function updatePlay() {
  $('play').setAttribute('aria-label',movie.paused?'播放':'暂停')
  $('play').firstElementChild.firstElementChild.setAttribute('href',movie.paused?'#play-icon':'#pause-icon')
}
function toggle() {
  if (!movie.paused) { movie.pause();return }
  if (movie.ended) movie.currentTime=0
  movie.play().catch(e=>{
    if (e.name!=='AbortError') fail('当前浏览器无法播放预览。')
  })
}
function nameDownloads(source) {
  const stem=source.replace(/\.[^.]+$/,'').replace(/^越框实况_/,'').replace(/_MP$/i,'')
  const base='越框实况_'+stem
  const first=(saves.get(base)||0)+1
  for (const [link,suffix] of [[$('save'),'_MP.jpg'],[$('mp4'),'.mp4']]) {
    let count=first
    const name=()=>base+(count>1?'_'+count:'')+suffix
    link.download=name()
    link.onclick=()=>{
      link.download=name()
      saves.set(base,Math.max(count,saves.get(base)||0))
      count++
    }
  }
}
function showResult({cover,lite,video,jpg}) {
  const old=result
  result={cover:URL.createObjectURL(cover),clip:URL.createObjectURL(video),live:URL.createObjectURL(jpg),lite}
  movie.pause()
  movie.src=$('mp4').href=result.clip
  movie.poster=poster.src=result.cover
  $('save').href=result.live
  nameDownloads(file.name)
  poster.hidden=false
  position(0)
  state('done')
  if (old) for (const url of [old.cover,old.clip,old.live]) URL.revokeObjectURL(url)
  toggle()
}
movie.onplaying=()=>{poster.hidden=true;updatePlay()}
movie.onpause=updatePlay
movie.ontimeupdate=()=>{if(!poster.hidden)return;position(movie.currentTime)}
movie.onended=()=>{poster.hidden=false;position(0);updatePlay()}
$('surface').onclick=$('play').onclick=toggle
scrub.oninput=()=>{
  movie.pause()
  poster.hidden=true
  movie.currentTime=Number(scrub.value)
  position(Number(scrub.value))
}
$('expand').onclick=()=>{
  const enlarged=player.classList.toggle('expanded')
  $('expand').setAttribute('aria-label',enlarged?'缩小预览':'放大预览')
  $('expand').querySelector('use').setAttribute('href',enlarged?'#close-icon':'#expand-icon')
}
document.onkeydown=e=>{if(e.key==='Escape' && player.classList.contains('expanded')) $('expand').click()}
$('help').onclick=()=>$('guide').showModal()
$('close').onclick=()=>$('guide').close()
$('guide').onclick=e=>{if(e.target===$('guide') && !e.target.matches(':hover')) e.target.close()}
$('viewPhoto').onclick=()=>{
  $('original').querySelector('img').src=thumb
  $('original').showModal()
}
$('original').onclick=()=>$('original').close()
$('original').onclose=()=>$('original').querySelector('img').removeAttribute('src')

function state(next) {
  mode=next
  const busy=next==='busy', done=next==='done'
  $('quality').disabled=busy
  $('model').disabled=busy
  $('finish').disabled=busy
  syncPhone($('model'),$('finish'),settings)
  $('edit').disabled=busy
  $('drop').disabled=busy
  $('pick').textContent=busy?'正在制作':file?'更换照片':'选择照片'
  $('making').hidden=!busy
  $('create').hidden=next!=='ready'
  $('results').hidden=!result
  $('results').classList.toggle('previous',!done)
  $('label').textContent=result?(done?'我的实况':'上次成品'):'实况示例'
  $('hint').textContent=done?finishLabel(settings)+' · '+(result.lite?'轻量':'原画')+' · 1080 × 1440 · 3.6 秒':hints[quality()]
}
function cancel() {
  if (editing()) {discardEditor();return}
  job++
  worker?.postMessage({cancel:true})
  state('ready')
}
function fail(message) {
  $('error').textContent=message
  $('error').hidden=false
}
function choose(input) {
  if (!input || mode==='busy' || editing()) return
  if (!/^image\/(png|jpeg|webp)$/.test(input.type) && !/\.(jpe?g|png|webp)$/i.test(input.name)) {
    fail('请选择 JPG、PNG 或 WebP 格式的照片。')
    return
  }
  worker?.postMessage({forgetPhoto:true})
  file=input
  settings={...settings,x:0,y:0,zoom:100,tilt:0}
  dateInfo=null
  $('tools').hidden=false
  $('dateSource').textContent='读取日期…'
  pendingDate=photoDate(input).then(info=>{
    if (file!==input) return
    dateInfo=info
    $('dateSource').textContent=info.source+' · '+dateText()
    $('dateLabel').textContent=dateText()
  })
  if (thumb) URL.revokeObjectURL(thumb)
  $('thumb').src=thumb=URL.createObjectURL(file)
  $('viewPhoto').hidden=false
  $('formats').textContent=file.name
  $('error').hidden=true
  state('ready')
}
$('drop').onclick=()=>$('file').click()
$('file').onchange=e=>{choose(e.target.files[0]);e.target.value=''}
document.ondragover=e=>{e.preventDefault();if(mode!=='busy')$('drop').classList.add('over')}
document.ondragleave=e=>{if(!e.relatedTarget)$('drop').classList.remove('over')}
document.ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');choose(e.dataTransfer.files[0])}
$('quality').onchange=()=>state('ready')
$('model').onchange=e=>{
  settings.model=e.target.value
  state('ready')
}
$('finish').onchange=e=>{
  settings.finish={...settings.finish,[settings.model]:Number(e.target.value)}
  state('ready')
}

function resourceProgress(bytes,total,retry) {
  const mb=n=>(n/1e6).toFixed(1)
  const action=retry?'网络波动，重试 '+retry+'/2':'准备制作资源'
  $('resourceText').textContent=action+(total?' · '+mb(bytes)+' / '+mb(total)+' MB':'…')
  $('resourceBar').value=total ? bytes/total : 0
  if (editing()) $('loadingDraft').textContent=$('resourceText').textContent
}
function preload() {
  if (loading || ready) return
  if (!window.isSecureContext || !window.DecompressionStream) {
    $('resourceText').textContent='请用新版 Chrome 或 Edge 打开 HTTPS 页面'
    return
  }
  loading=true
  $('retry').hidden=true
  $('resourceBar').hidden=false
  resourceProgress(0,0)
  if (!worker) {
    worker=new Worker('js/resources.js?v=4')
    worker.onmessage=handleWorker
    worker.onerror=()=>{
      worker.terminate()
      worker=null
      ready=loading=false
      downloadFailed()
    }
  }
  worker.postMessage({prepare:true})
}
function downloadFailed() {
  $('resourceText').textContent='资源下载中断，请检查网络'
  $('retry').hidden=false
  if (mode==='busy' || editing()) cancel()
}
function handleWorker({data:d}) {
  if ('bytes' in d) return resourceProgress(d.bytes,d.total,d.retry)
  if ('ready' in d) {
    loading=false
    if (!d.ready) return downloadFailed()
    ready=true
    $('resourceText').textContent='制作资源已就绪'
    $('resourceBar').hidden=true
    if (mode==='busy' || editing()) produce()
    return
  }
  if (d.id!==job) {d.bitmap?.close();return}
  if (d.error) {
    cancel()
    fail(d.error)
  } else if (d.bitmap) {
    if (editing()) showDraft(d.bitmap)
    else d.bitmap.close()
  }
  else if (d.jpg) showResult(d)
  else if (editing()) $('loadingDraft').textContent=d.message
  else {
    $('progress').value=d.value
    $('message').textContent=d.message
  }
}
function start(preview=false) {
  if (!file) { $('file').click();return }
  if (!window.isSecureContext || !window.OffscreenCanvas || !window.VideoEncoder || !window.DecompressionStream) {
    fail('需要支持 WebGL 2、WebCodecs 的浏览器，请用新版 Chrome 或 Edge 打开 HTTPS 页面。')
    return
  }
  $('error').hidden=true
  if (preview) {
    movie.pause()
    openEditor(settings,dateText(),
      (options,index,quick)=>worker.postMessage({redraw:true,settings:options,index,quick}),
      (options,make)=>{
        if (options) {
          settings=options
          state(make?'busy':'ready')
        }
        if (make) {
          $('progress').hidden=false
          $('progress').value=38
          $('message').textContent='准备导出'
          worker.postMessage({exportDraft:true,settings})
        } else {
          job++
          worker?.postMessage({cancel:true})
        }
      })
  } else state('busy')
  $('progress').hidden=!ready
  if (!ready) {
    if (preview) $('loadingDraft').textContent='正在下载制作资源…'
    else $('message').textContent='资源就绪后将自动制作'
    preload()
    return
  }
  produce()
}
async function produce() {
  const id=++job
  await pendingDate
  if (id!==job) return
  $('progress').hidden=false
  $('progress').value=1
  $('message').textContent='读取静态画面'
  worker.postMessage({id,file,date:dateText(),quality:quality(),settings,preview:editing()})
}
$('create').onclick=$('again').onclick=()=>start()
$('edit').onclick=()=>start(true)
$('cancel').onclick=cancel
$('retry').onclick=preload
window.addEventListener('online',preload)
preload()
