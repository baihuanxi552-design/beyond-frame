"""Build a static site. Each chunk is independently cacheable and verifiable."""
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
    'k70': 'assets/k70.glb',
}


def prepare(site):
    data = site/'data'
    data.mkdir(parents=True, exist_ok=True)
    public = ['index.html', 'style.css', 'mark.svg', 'js/app.js', 'js/resources.js','js/date.js','js/editor.js',
              'assets/cover.jpg', 'assets/demo.mp4', 'assets/finishes.webp']
    for path in [ROOT/name for name in public] + list((ROOT/'lib').glob('*LICENSE*')) + [
            ROOT/'lib/Apache-2.0.txt', ROOT/'lib/onnxruntime-ThirdPartyNotices.txt']:
        dest = site/path.relative_to(ROOT)
        dest.parent.mkdir(exist_ok=True)
        shutil.copyfile(path, dest)

    parts, files = [], []
    bundle = bytearray()
    for name, path in SOURCES.items():
        raw = (ROOT/path).read_bytes()
        files.append([name, len(raw), path.endswith(('.js', '.mjs'))])
        bundle.extend(raw)
    for i in range(0, len(bundle), 1024 * 1024):
        raw = bundle[i:i + 1024 * 1024]
        digest = hashlib.sha256(raw).hexdigest()
        packed = gzip.compress(bytes(raw), compresslevel=6, mtime=0)
        (data/(digest+'.bin')).write_bytes(packed)
        parts.append([digest, len(packed)])
    (data/'pack.json').write_text(json.dumps({'parts':parts, 'files':files}, separators=(',', ':')),
                                  encoding='utf-8')
    print(f'{len(parts)} parts, {sum(size for _, size in parts):,} bytes')


if __name__ == '__main__':
    prepare(Path(sys.argv[1]))
