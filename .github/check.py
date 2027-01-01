"""Browser regression test. No uploads, user input or persistent media."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import perf_counter
import json
import shutil
import subprocess
from xml.etree import ElementTree

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright
from prepare import ROOT, prepare


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {'.js':'text/javascript', '.mjs':'text/javascript', '.wasm':'application/wasm'}

    def log_message(self, *args):
        pass


def check(jpg, mp4):
    with Image.open(jpg) as image:
        image.load()
        assert image.size == (1080, 1440)
        assert image.getexif().get_ifd(34665)[39425] == b'\x01'
        xmp = ElementTree.fromstring(image.info['xmp'])
    clip = mp4.read_bytes()
    assert jpg.read_bytes().endswith(b'\xff\xd9' + clip)
    meta = xmp.find('.//{*}Description').attrib
    for name in ['MicroVideoOffset', 'VideoLength']:
        assert any(k.endswith('}'+name) and v==str(len(clip)) for k,v in meta.items())
    info = subprocess.check_output(['ffprobe','-v','error','-count_frames',
        '-show_streams','-of','json',str(mp4)])
    stream, = json.loads(info)['streams']
    assert (stream['width'],stream['height']) == (1080,1440)
    assert stream['codec_name']=='h264' and stream['pix_fmt']=='yuv420p'
    assert stream['nb_read_frames']=='108' and stream['avg_frame_rate']=='30/1'
    assert abs(float(stream['duration'])-3.6)<.0001
    print('Validated JPEG + matching H.264 clip, 1080 x 1440, 108 frames at 30 fps.')


def model_data(name):
    raw = (ROOT/'assets'/name).read_bytes()
    doc = json.loads(raw[20:20+int.from_bytes(raw[12:16], 'little')])
    return doc, {m['name']:m['primitives'] for m in doc['meshes']}


# In the shared phone coordinates +Y is the receiver end. GLB units are metres.
doc, meshes = model_data('meizu.glb')
for name in ('USB-C', 'Tongue', 'Speaker', '3.5 mm', 'Headphone rim'):
    for part in meshes[name]:
        bounds = doc['accessors'][part['attributes']['POSITION']]
        assert bounds['max'][1] < -.079, f'{name} must be on the bottom edge'

# The shaders use material indices, including on the curved edges of each part.
doc, meshes = model_data('k70.glb')
assert {p['material'] for p in meshes['1.3 mm glass deco']} == {4}
assert {p['material'] for p in meshes['Matte aluminium']} == {2}


with TemporaryDirectory() as tmp, sync_playwright() as playwright:
    # A synthetic test card exercises the solid background path without personal photos.
    root = Path(tmp)
    image = Image.new('RGB',(465,620),'#70c4f4')
    draw = ImageDraw.Draw(image)
    draw.ellipse((135,50,330,245),fill='#fa8554')
    draw.rounded_rectangle((45,224,420,640),90,fill='#314272')
    image.save(root/'input.png')
    site = root/'site'
    prepare(site)
    # Test harness only. Raw code and the test fixture aren't published.
    (site/'.github').mkdir()
    for path in ['.github/foreground-test.js','lib/opencv.js','js/portrait.js']:
        shutil.copyfile(ROOT/path, site/path)
    server = ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(site)))
    Thread(target=server.serve_forever,daemon=True).start()
    browser = playwright.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    page.on('pageerror',lambda e:print(e))
    page.on('console',lambda m:print(m.text[:600]) if m.type=='error' else None)
    requests = []
    origin = f'http://127.0.0.1:{server.server_port}/'
    page.context.on('request',lambda r:requests.append((r.url,r.method)) if r.url.startswith('http') else None)
    parts = json.loads((site/'data/pack.json').read_text())['parts']
    urls = [origin+'data/'+digest+'.bin' for digest,_ in parts]
    hits = []
    if len(urls)==1:
        # Two dropped connections and one corrupt response must all be rejected.
        def interrupt(route):
            url = route.request.url
            hits.append(url)
            if hits.count(url)<=2:
                route.abort()
            elif hits.count(url)==3:
                route.fulfill(path=site/'data/pack.json')
            else:
                route.continue_()
        page.context.route('**/data/*.bin',interrupt)
        page.goto(origin)
        page.locator('#retry').wait_for(timeout=60000)
        assert hits==[urls[0]]*3
        page.click('#retry')
        page.get_by_text('制作资源已就绪',exact=True).wait_for(timeout=60000)
        assert hits==[urls[0]]*4
        hits.clear()
        page.reload()
        page.get_by_text('制作资源已就绪',exact=True).wait_for(timeout=60000)
        assert not hits
    else:
        # Refuse one part and corrupt another. Other verified parts must survive retry and reload.
        blocked = urls[4]
        def interrupt(route):
            url = route.request.url
            hits.append(url)
            if url==blocked:
                route.abort()
            elif url==urls[1] and hits.count(url)==1:
                route.fulfill(path=site/'data'/(parts[0][0]+'.bin'))
            else:
                route.continue_()
        page.context.route('**/data/*.bin',interrupt)
        page.goto(origin)
        page.locator('#retry').wait_for(timeout=60000)
        assert hits.count(blocked)==3 and hits.count(urls[1])==2
        blocked = None
        page.click('#retry')
        page.get_by_text('制作资源已就绪',exact=True).wait_for(timeout=60000)
        assert set(hits)==set(urls) and len(hits)==len(parts)+4
        hits.clear()
        page.reload()
        page.get_by_text('制作资源已就绪',exact=True).wait_for(timeout=60000)
        assert not hits
    print('Same-origin auto download, integrity check, retry and cache reuse passed.')
    assert page.evaluate("""async()=>await new Promise((resolve,reject)=>{
      const worker=new Worker('.github/foreground-test.js')
      worker.onmessage=e=>{worker.terminate();resolve(e.data)}
      worker.onerror=e=>reject(Error(e.message))
    })""")
    page.context.set_offline(True)
    offline = len(requests)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('WebGL renderer:',page.evaluate("""() => {
      const gl=document.createElement('canvas').getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    }"""))
    # Metadata takes priority over a camera filename. Invalid dates use the device date.
    pick=page.locator('#file')
    exif=Image.Exif()
    exif[34665]={36867:'2024:02:29 23:59:00'}
    for ext in ('jpg','png','webp'):
        path=root/('IMG_20200101_021345.'+ext)
        image.save(path,exif=exif)
        pick.set_input_files(path)
        expect(page.locator('#dateSource')).to_have_text('拍摄日期 · 2024.02.29')
    for name,expected in [('MVIMG_20261224_173244.jpg','文件名日期 · 2026.12.24'),
                          ('IMG_20250229.jpg','制作当天')]:
        image.save(root/name)
        pick.set_input_files(root/name)
        expect(page.locator('#dateSource')).to_contain_text(expected)
    pick.set_input_files(root/'input.png')
    expect(page.locator('#dateSource')).to_contain_text('制作当天')
    assert page.locator('#thumb').evaluate("""async img=>{
      await img.decode()
      return getComputedStyle(img).objectFit==='contain' && img.height>=128
    }""")
    page.click('#viewPhoto')
    assert page.locator('#original').is_visible()
    page.click('#closeOriginal')
    # Count actual segmentation starts, including those hidden by a fast preview.
    manager=next(w for w in page.workers if '/js/resources.js' in w.url)
    manager.evaluate("""()=>{
      self.cutouts=0
      self.Worker=class extends Worker {
        constructor(url,options) {
          super(url,options)
          if (url===assets.portrait) self.cutouts++
        }
      }
    }""")
    start = perf_counter()
    expect(page.locator('#model input:checked')).to_have_value('k100')
    assert page.locator('#finish span').all_text_contents()==['流金白','黑色','赤霞珠红','追风蓝']
    expect(page.locator('#finish input:checked')).to_have_value('0')
    page.locator('#finish input[value="2"]').check()
    page.locator('#model input[value=k70]').check()
    assert page.locator('#finish span').all_text_contents()==['墨羽黑']
    page.locator('#model input[value=k100]').check()
    expect(page.locator('#finish input:checked')).to_have_value('2')
    page.click('#edit')
    expect(page.locator('#apply')).to_be_enabled(timeout=90000)
    assert page.locator('#workbench').evaluate('el=>el.scrollWidth<=el.clientWidth')
    # Input alone must change the original canvas before pointer release or Apply.
    page.click('[data-pane=effects]')
    page.evaluate("""()=>{
      const ctx=document.querySelector('#preview').getContext('2d')
      const pixels=()=>ctx.getImageData(0,1150,1080,250).data
      const initial=pixels()
      window.adjust=(id,value)=>{
        const el=document.getElementById(id)
        el.value=value
        el.dispatchEvent(new Event('input',{bubbles:true}))
      }
      window.changed=()=>pixels().filter((v,i)=>Math.abs(v-initial[i])>10).length
    }""")
    for key,default,limit in [('blur',100,250),('bend',100,200),('fringe',0,100),('light',100,200)]:
        page.evaluate('([id,v])=>adjust(id,v)',[key,limit])
        page.wait_for_function('()=>changed()>3000')
        page.evaluate('([id,v])=>adjust(id,v)',[key,default])
        page.wait_for_function('()=>changed()===0')
    page.click('[data-pane=capsule]')
    page.evaluate("adjust('down',-70)")
    page.wait_for_function('()=>changed()>3000')
    page.evaluate("adjust('down',0)")
    page.wait_for_function('()=>changed()===0')
    page.click('#watch')
    page.wait_for_function("()=>document.querySelector('#frame').valueAsNumber<40")
    page.evaluate("""()=>{
      document.querySelector('[data-pane=placement]').click()
      adjust('zoom',120)
      document.querySelector('[data-pane=wording]').click()
      adjust('title','Live')
    }""")
    expect(page.locator('#watch')).to_have_attribute('aria-label','暂停动画')
    page.click('#watch')
    page.evaluate("()=>{adjust('title','');adjust('zoom',100)}")
    page.click('[data-pane=placement]')
    page.wait_for_function('()=>changed()===0')
    print('Verified live glass controls, capsule movement and editing during playback.')
    page.locator('#preview').press('Shift+ArrowRight')
    expect(page.locator('#x')).to_have_value('20')
    page.click('#autoFit')
    expect(page.locator('#x')).to_have_value('0')
    page.click('[data-pane=handset]')
    expect(page.locator('#draftFinish input:checked')).to_have_value('2')
    expect(page.locator('#frame')).to_have_value('12')
    # Check the rendered back, not just the state of the colour picker.
    for i in range(4):
        page.locator(f'#draftFinish input[value="{i}"]').check()
        page.wait_for_function("""i=>{
          const [r,g,b]=document.querySelector('#preview').getContext('2d').getImageData(540,720,1,1).data
          return [r>190 && b>190, r<90 && b<100, r-g>20 && b<150, b-r>38][i]
        }""",arg=i)
    page.locator('#draftModel input[value=k70]').check()
    assert page.locator('#draftFinish span').all_text_contents()==['墨羽黑']
    expect(page.locator('#title')).to_have_attribute('placeholder','REDMI K70')
    # The K70's flash and basalt panel are both visible at this angle.
    page.wait_for_function("""()=>{
      const ctx=document.querySelector('#preview').getContext('2d')
      return ctx.getImageData(509,420,1,1).data[1]>180 && ctx.getImageData(540,720,1,1).data[2]<65
    }""")
    # Both the heavier 50MP OIS and the finer AI CAMERA lettering must survive downsampling.
    assert page.locator('#preview').evaluate("""canvas=>{
      const ctx=canvas.getContext('2d')
      return [270,392].every(y=>{
        const pixels=ctx.getImageData(600,y,108,28).data
        return pixels.filter((v,i)=>i%4===1 && v>155).length>130
      })
    }""")
    page.locator('#draftModel input[value=meizu]').check()
    assert page.locator('#draftFinish span').all_text_contents()==['远山白','静夜黑','极光蓝']
    expect(page.locator('#title')).to_have_attribute('placeholder','魅族 16th Plus')
    for i in range(3):
        page.locator(f'#draftFinish input[value="{i}"]').check()
        page.wait_for_function("""i=>{
          const ctx=document.querySelector('#preview').getContext('2d')
          const [r,g,b]=ctx.getImageData(540,720,1,1).data
          return [r>195 && b>200, r<80 && b<90, g-r>85 && b-r>85][i]
        }""",arg=i)
    # Confirm that the print, rotating record and ice render together offline.
    page.click('[data-pane=capsule]')
    page.check('#instant')
    page.select_option('#style','4')
    page.select_option('#material','frost')
    expect(page.locator('#frost')).to_be_visible()
    page.locator('#frost').fill('100')
    page.wait_for_function("""()=>{
      const ctx=document.querySelector('#preview').getContext('2d')
      const red=(x,y)=>ctx.getImageData(x,y,1,1).data[0]
      return red(220,1277)<90 && red(802,1277)>225 &&
        red(48,400)>red(12,400)+30 && red(540,1200)>145
    }""")
    page.uncheck('#instant')
    page.select_option('#style','0')
    page.select_option('#material','live')
    expect(page.locator('#frost')).to_be_hidden()
    page.click('[data-pane=handset]')
    # Check the dual flash, panel and red dot on each 17 Ultra while offline.
    for model,colors in [('mi17',['星空绿','冷烟紫','白色','黑色']),('leica',['黑色','米白色','黑银色'])]:
        page.locator(f'#draftModel input[value={model}]').check()
        assert page.locator('#draftFinish span').all_text_contents()==colors
        title='Xiaomi 17 Ultra'+(' 徕卡版' if model=='leica' else '')
        expect(page.locator('#title')).to_have_attribute('placeholder',title)
        for i in range(len(colors)):
            page.locator(f'#draftFinish input[value="{i}"]').check()
            page.wait_for_function("""([model,i])=>{
              const ctx=document.querySelector('#preview').getContext('2d')
              const pixel=(x,y)=>ctx.getImageData(x,y,1,1).data
              const [r,g,b]=pixel(540,720)
              if (pixel(534,269)[1]<180) return false
              if (model==='mi17') return [g-r>35, b-g>14 && r>145, g>200, b<65 && r<60][i]
              if (pixel(311,251)[0]<180) return false
              const split=pixel(355,720)[0]-r
              return [r<55 && split>14, r>175 && r>b+5, r<55 && split<8][i]
            }""",arg=[model,i])
    page.locator('#draftModel input[value=mi17]').check()
    expect(page.locator('#draftFinish input:checked')).to_have_value('3')
    page.locator('#draftModel input[value=k100]').check()
    expect(page.locator('#draftFinish input:checked')).to_have_value('3')
    expect(page.locator('#title')).to_have_attribute('placeholder','REDMI K100 Pro Max')
    page.click('[data-pane=wording]')
    page.fill('#title','Sample')
    page.locator('#logoFile').set_input_files(root/'input.png')
    page.locator('#logoSample img').wait_for()
    page.click('[data-pane=weather]')
    page.check('#snow')
    page.click('#applyMake')
    page.locator('#results:visible,#error:visible').wait_for(timeout=480000)
    assert not page.locator('#error').is_visible(),page.inner_text('#error')
    print('Render time',round(perf_counter()-start,2),'seconds,',page.inner_text('#hint'))
    expect(page.locator('#finish input:checked')).to_have_value('3')
    expect(page.locator('#hint')).to_contain_text('追风蓝')
    for selector,filename,expected in [('#mp4','video.mp4','越框实况_input.mp4'),
                                       ('#save','live.jpg','越框实况_input_MP.jpg')]:
        with page.expect_download() as download:
            page.click(selector)
        assert download.value.suggested_filename==expected
        download.value.save_as(root/filename)
    # The full export must also show the blue back at frame 12.
    rgb=subprocess.check_output(['ffmpeg','-v','error','-ss','0.4','-i',str(root/'video.mp4'),
        '-vf','crop=16:16:532:712,scale=1:1,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'])
    assert rgb[2]>rgb[0]+35
    # Snow forms a continuous bright cap above both separated glass shapes.
    with Image.open(root/'live.jpg') as cover:
        for left,right in [(215,235),(470,805)]:
            band=cover.crop((left,1194,right,1197)).convert('L')
            assert sum(band.histogram()[222:])>band.width*band.height*.8
    # Selecting another file, changing quality or cancelling must not replace the player.
    def snapshot():
        return page.evaluate("""()=>{
          const movie=document.querySelector('#movie')
          return [movie.src,movie.currentTime,document.querySelector('#poster').src,
            document.querySelector('#save').href,document.querySelector('#mp4').href]
        }""")
    page.locator('#movie').evaluate('video=>{video.pause(); video.currentTime=1.25}')
    before=snapshot()
    assert before[0].startswith('blob:')
    # Export, dismiss and reopen at another quality must reuse the same cutout.
    for change_quality in (False,True):
        if change_quality:
            page.locator('input[value=lite]').check()
        page.click('#edit')
        expect(page.locator('#apply')).to_be_enabled(timeout=60000)
        assert manager.evaluate('cutouts')==1
        page.click('#dismiss')
    assert snapshot()==before
    # Different pixels under the same filename must invalidate the cached layers.
    image.transpose(Image.Transpose.ROTATE_90).save(root/'landscape.png')
    pick.set_input_files({'name':'input.png','mimeType':'image/png','buffer':(root/'landscape.png').read_bytes()})
    page.click('#edit')
    expect(page.locator('#apply')).to_be_enabled(timeout=60000)
    assert manager.evaluate('cutouts')==2
    page.click('#apply')
    print('Reused the cutout across edits and invalidated it on same-name replacement.')
    assert snapshot()==before
    page.click('#create')
    page.click('#cancel')
    assert snapshot()==before and page.locator('#save').is_visible()
    with page.expect_download() as download:
        page.click('#save')
    assert download.value.suggested_filename=='越框实况_input_2_MP.jpg'
    assert all(url.startswith(origin) and method=='GET' for url,method in requests)
    assert len(requests)==offline
    browser.close()
    server.shutdown()
    check(root/'live.jpg',root/'video.mp4')
