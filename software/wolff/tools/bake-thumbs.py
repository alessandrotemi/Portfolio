"""Draws the pictures of the ready-made parts once: python3 tools/bake-thumbs.py URL  ->  assets/thumbs.js
URL: the running page, for example http://127.0.0.1:8000/index.html. Needs playwright and Chrome."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server'])
    g = b.new_page(viewport={'width': 900, 'height': 700}); g.goto(sys.argv[1]); g.wait_for_function('!!window.wolff')
    T = g.evaluate("""async () => { const { MODELS, buildModel } = await import(new URL('src/models.js', location.href).href), o = {}; for (const k of Object.keys(MODELS)) { const im = new Image(); im.src = window.wolff.view.thumb((await buildModel(k)).mesh, 160, 116); await im.decode(); const c = document.createElement('canvas'); c.width = 320; c.height = 232; c.getContext('2d').drawImage(im, 0, 0, 320, 232); o[k] = c.toDataURL('image/webp', 0.82); } return o; }""")
    b.close()
out = pathlib.Path(__file__).parent.parent / 'assets/thumbs.js'
out.write_text('// Drawn by tools/bake-thumbs.py\nexport default ' + json.dumps(T, indent=1) + ';\n'); print(len(T), 'pictures,', out.stat().st_size, 'bytes')
