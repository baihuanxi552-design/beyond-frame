const $=id=>document.getElementById(id)
const movie=$('movie'), poster=$('poster'), player=$('player'), scrub=$('scrub')
let file,worker,thumb,cover,clip,live,date,mode,lite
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
function preview() {
  movie.pause()
  movie.src=clip||'assets/demo.mp4'
  poster.src=cover||'assets/cover.jpg'
  poster.hidden=false
  $('label').textContent=clip?'我的实况':cover?'封面预览':'实况示例'
  $('play').disabled=$('surface').disabled=scrub.disabled=!!cover&&!clip
  position(0)
  updatePlay()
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

function state(next) {
  mode=next
  const busy=next==='busy'
  $('quality').disabled=busy
  $('drop').disabled=busy
  $('pick').textContent=busy?'正在制作':file?'更换照片':'选择照片'
  $('making').hidden=!busy
  $('create').hidden=next!=='ready'
  $('results').hidden=next!=='done'
  $('hint').textContent=next==='done'?(lite?'轻量':'原画')+' · 1080 × 1440 · 3.6 秒':hints[quality()]
}
function clearResult() {
  worker?.terminate()
  worker=null
  for (const url of [clip,cover,live]) if (url) URL.revokeObjectURL(url)
  clip=cover=live=null
  $('error').hidden=true
  preview()
  state('ready')
}
function fail(message) {
  $('error').textContent=message
  $('error').hidden=false
}
function choose(input) {
  if (!input || mode==='busy') return
  if (!/^image\/(png|jpeg|webp)$/.test(input.type) && !/\.(jpe?g|png|webp)$/i.test(input.name)) {
    fail('请选择 JPG、PNG 或 WebP 格式的照片。')
    return
  }
  file=input
  if (thumb) URL.revokeObjectURL(thumb)
  $('thumb').src=thumb=URL.createObjectURL(file)
  $('thumb').hidden=false
  $('formats').textContent=file.name
  clearResult()
}
$('drop').onclick=()=>$('file').click()
$('file').onchange=e=>{choose(e.target.files[0]);e.target.value=''}
document.ondragover=e=>{e.preventDefault();if(mode!=='busy')$('drop').classList.add('over')}
document.ondragleave=e=>{if(!e.relatedTarget)$('drop').classList.remove('over')}
document.ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');choose(e.dataTransfer.files[0])}
$('quality').onchange=()=>{if(mode==='done')clearResult();else state('ready')}

function run(url,kind,data,transfer=[]) {
  worker=new Worker(url,{type:kind})
  worker.onerror=()=>{
    clearResult()
    fail('无法启动处理程序，请检查网络并重新加载页面。')
  }
  worker.onmessage=({data:d})=>{
    if (d.error) {
      clearResult()
      fail(d.error)
    } else if (d.subject) {
      worker.terminate()
      run('js/render.js','module',{photo:d,date,quality:quality()},[d.bg.buffer,d.rgb.buffer,d.cut.buffer])
    } else if (d.cover) {
      cover=URL.createObjectURL(d.cover)
      lite=d.lite
      preview()
    } else if (d.jpg) {
      worker.terminate()
      worker=null
      $('save').href=live=URL.createObjectURL(d.jpg)
      $('mp4').href=clip=URL.createObjectURL(d.video)
      const name='越框实况_'+date.replaceAll('.','')
      $('save').download=name+'_MP.jpg'
      $('mp4').download=name+'.mp4'
      state('done')
      preview()
      toggle()
    } else {
      $('progress').value=d.value
      $('message').textContent=d.message
    }
  }
  worker.postMessage(data,transfer)
}
function start() {
  if (!file) { $('file').click();return }
  if (!window.isSecureContext || !window.OffscreenCanvas || !window.VideoEncoder) {
    fail('需要支持 WebGL 2、WebCodecs 的浏览器，请用新版 Chrome 或 Edge 打开 HTTPS 页面。')
    return
  }
  clearResult()
  state('busy')
  const now=new Date()
  date=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('.')
  $('progress').value=1
  $('message').textContent='读取静态画面'
  run('js/portrait.js','classic',file)
}
$('create').onclick=$('again').onclick=start
$('cancel').onclick=clearResult
