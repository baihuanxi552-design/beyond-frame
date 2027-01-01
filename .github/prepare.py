"""Build a static site with one gzip resource bundle verified by SHA-256."""
from pathlib import Path
import gzip
import hashlib
import json
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'cv': 'lib/opencv.js',
    'phone': 'assets/phone.glb',
    'ort': 'lib/ort-wasm-simd-threaded.wasm',
    'pp': 'assets/pphumanseg.onnx',
    'modnet': 'assets/modnet.onnx',
    'runtime': 'lib/ort.wasm.min.mjs',
    'glue': 'lib/ort-wasm-simd-threaded.mjs',
    'muxer': 'lib/mp4-muxer.mjs',
    'portrait': 'js/portrait.js',
    'render': 'js/render.js',
    'studio': 'js/studio.js',
    'lettering': 'assets/lettering.png',
    'timeline': 'assets/timeline.json',
    'motion': 'assets/motion.xmp',
    'vertex': 'shaders/phone.vert',
    'frag': 'shaders/phone.frag',
    'composition': 'shaders/composite.frag',
    'liquid': 'shaders/glass.frag',
    'resize': 'shaders/resize.frag',
    'pack': 'shaders/i420.frag',
    'meizu': 'assets/meizu.glb',
    'meizuLetters': 'assets/meizu-lettering.png',
    'k70': 'assets/k70.glb',
    'mi17': 'assets/mi17.glb',
    'leica': 'assets/leica.glb',
    'silver': 'assets/silver.glb',
    'miLetters': 'assets/mi17-lettering.png',
}


def prepare(site):
    data = site/'data'
    data.mkdir(parents=True, exist_ok=True)
    public = ['index.html', 'style.css', 'mark.svg', 'js/app.js', 'js/resources.js','js/date.js','js/editor.js',
              'assets/cover.jpg', 'assets/demo.mp4', 'assets/finishes.webp', 'assets/mi17.webp', 'assets/meizu.webp']
    for path in [ROOT/name for name in public] + list((ROOT/'lib').glob('*LICENSE*')) + [
            ROOT/'lib/Apache-2.0.txt', ROOT/'lib/onnxruntime-ThirdPartyNotices.txt']:
        dest = site/path.relative_to(ROOT)
        dest.parent.mkdir(exist_ok=True)
        shutil.copyfile(path, dest)

    bundle, files = bytearray(), []
    for name, path in SOURCES.items():
        raw = (ROOT/path).read_bytes()
        files.append([name, len(raw), path.endswith(('.js', '.mjs'))])
        bundle.extend(raw)
    digest = hashlib.sha256(bytes(bundle)).hexdigest()
    packed = gzip.compress(bytes(bundle), compresslevel=6, mtime=0)
    (data/(digest+'.bin')).write_bytes(packed)
    parts = [[digest, len(packed)]]
    (data/'pack.json').write_text(json.dumps({'parts':parts, 'files':files}, separators=(',', ':')),
                                  encoding='utf-8')
    print(f'1 part, {len(packed):,} bytes')


if __name__ == '__main__':
    prepare(Path(sys.argv[1]))
