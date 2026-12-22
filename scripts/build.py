"""Package the native Sites Worker with a small baseline image fallback."""
import base64
from io import BytesIO
import json
from pathlib import Path
import shutil

from PIL import Image

base=Path(__file__).resolve().parents[1]
dist=base/'dist'
(dist/'server').mkdir(parents=True,exist_ok=True)
(dist/'.openai').mkdir(exist_ok=True)
shutil.copy(base/'.openai/hosting.json',dist/'.openai/hosting.json')
pages={}
for route,path,fmt in [
 ('/','src/index.html','text/html'),('/index.html','src/index.html','text/html'),
 ('/app.js','src/app.js','text/javascript'),('/styles.css','src/styles.css','text/css'),('/atlas.json','assets/atlas.json','application/json')
]:
    pages[route]=[(base/path).read_text(encoding='utf-8'),fmt+'; charset=utf-8']
images={}
for path in sorted((base/'assets/images').glob('*.webp')):
    encoded=BytesIO()
    with Image.open(path) as im:
        if path.stem=='hero':
            im.thumbnail((1080,1080));quality=72
        elif path.stem=='amrg-mark':
            im.thumbnail((350,350));quality=81
        else:
            im.thumbnail((293,293));quality=34
        im.save(encoded,'WEBP',quality=quality,method=4)
    images['/images/'+path.name]=base64.b64encode(encoded.getvalue()).decode()
parts=lambda data: json.dumps(data,ensure_ascii=False,separators=(',',':'))
script='const PAGES='+parts(pages)+';\nconst IMAGES='+parts(images)+';\n'+(base/'src/worker.js').read_text(encoding='utf-8')
(dist/'server/index.js').write_text(script)
print('Worker bundle',round(len(script.encode())/1024/1024,2),'MiB with',len(images),'embedded image previews')
