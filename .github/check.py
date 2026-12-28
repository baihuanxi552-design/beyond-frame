"""Browser regression test. No uploads, user input or persistent media."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import perf_counter
import json
import subprocess
from xml.etree import ElementTree

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {'.js':'text/javascript', '.mjs':'text/javascript', '.wasm':'application/wasm'}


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


with TemporaryDirectory() as tmp, sync_playwright() as playwright:
    # A synthetic test card exercises the solid background path without personal photos.
    root = Path(tmp)
    image = Image.new('RGB',(465,620),'#70c4f4')
    draw = ImageDraw.Draw(image)
    draw.ellipse((135,50,330,245),fill='#fa8554')
    draw.rounded_rectangle((45,224,420,640),90,fill='#314272')
    image.save(root/'input.png')
    server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
    Thread(target=server.serve_forever,daemon=True).start()
    browser = playwright.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    page.on('pageerror',lambda e:print(e))
    page.on('console',lambda m:print(m.text[:600]) if m.type=='error' else None)
    requests = []
    page.on('request',lambda r:requests.append(r.method) if r.url.startswith('http') else None)
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('WebGL renderer:',page.evaluate("""() => {
      const gl=document.createElement('canvas').getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    }"""))
    page.locator('#file').set_input_files(root/'input.png')
    start = perf_counter()
    page.click('#create')
    page.locator('#results:visible,#error:visible').wait_for(timeout=480000)
    assert not page.locator('#error').is_visible(),page.inner_text('#error')
    print('Render time',round(perf_counter()-start,2),'seconds,',page.inner_text('#hint'))
    for selector,filename in [('#mp4','video.mp4'),('#save','live.jpg')]:
        with page.expect_download() as download:
            page.click(selector)
        download.value.save_as(root/filename)
    assert set(requests)=={'GET'}
    browser.close()
    server.shutdown()
    check(root/'live.jpg',root/'video.mp4')
