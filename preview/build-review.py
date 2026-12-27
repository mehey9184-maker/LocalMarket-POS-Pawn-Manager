"""Create a static Cloudflare-only mock preview from a previously compiled Vite dist.
Never includes the Express server, real environment credentials or a production build override."""
from pathlib import Path
import shutil, re
here=Path(__file__).resolve().parent
dist=here.parent/'dist'
out=here.parent/'review-static'
if out.exists():shutil.rmtree(out)
out.mkdir()
for f in ('assets','brand'):
    shutil.copytree(dist/f,out/f)
for f in ('manifest.json','icon-192.png','icon-512.png','icon.ico','icon.png'):
    shutil.copy2(dist/f,out/f)
shutil.copy2(here/'bootstrap.js',out/'review-bootstrap.js')
shutil.copy2(here/'banner.css',out/'review-banner.css')
shutil.copytree(here/'business',out/'business')
s=(dist/'index.html').read_text()
s=s.replace('</head>','  <script src="/review-bootstrap.js"></script>\n  <link rel="stylesheet" href="/review-banner.css">\n</head>')
s=s.replace('<body class=', '<body class=',1).replace('<div id="root"></div>', '''<aside id="review-bar" aria-label="Review preview controls"><div><strong>REVIEW ONLY</strong> · <span id="review-message">Fictional data · no live transactions</span></div><div id="review-controls"><a href="/business/">Choose business type ↗</a><label for="review-role">View as</label><select id="review-role"><option value="owner">Owner</option><option value="manager">Manager</option><option value="senior_cashier">Senior cashier</option><option value="cashier">Cashier</option><option value="new-owner">New shop setup</option><option value="guest">Sign-in screen</option></select><button type="button" id="review-reset">Reset demo</button></div></aside><div id="root"></div>''')
(out/'index.html').write_text(s)
# No service worker for review, no remote calls, no native or backend code.
(out/'_headers').write_text("""/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-cache
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; media-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
""")
print('Static review only:',out)
