import { Controller, Get, Header, Param } from '@nestjs/common';
import { Public } from '../auth/auth.js';
import { VIEWER_JS } from './link-viewer.generated.js';

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  'img-src blob:',
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const CSS = `
:root{--primary:#005B45;--on-primary:#fff;--gold-soft:#FFF4D1;--on-gold:#003D2B;--canvas:#FAFAF8;--surface:#fff;--ink:#003D2B;--muted:#4F655D;--line:#D5E6DF}
@media (prefers-color-scheme:dark){:root{--primary:#65B8A5;--on-primary:#003D2B;--gold-soft:#3A3410;--on-gold:#FFE8A3;--canvas:#00261B;--surface:#003D2B;--ink:#FFFFFF;--muted:#A7C4BA;--line:#14523F}}
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:17px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif}
header{padding:20px;display:flex;gap:10px;align-items:center;font-weight:600}
header .logo{width:32px;height:32px;border-radius:8px;background:var(--primary);color:var(--on-primary);display:grid;place-items:center;font-size:14px}
main{max-width:640px;margin:0 auto;padding:0 20px 48px;display:grid;gap:16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:20px}
h1{font-size:24px;margin:4px 0 8px}h2{font-size:19px;margin:0 0 12px}
.eyebrow{margin:0;color:var(--primary);font-size:14px;font-weight:600}.muted{color:var(--muted);margin:0}
.note{margin:16px 0 0;padding:12px 16px;border-radius:12px;background:var(--gold-soft);color:var(--on-gold)}
dl{margin:0;display:grid;gap:4px}dt{color:var(--muted);font-size:14px;margin-top:8px}dd{margin:0;word-break:break-word}
.button{display:block;margin-top:12px;padding:14px 16px;border-radius:8px;background:var(--primary);color:var(--on-primary);text-decoration:none;text-align:center;font-weight:600}
.preview{display:block;max-width:100%;border-radius:8px;margin-top:12px;border:1px solid var(--line)}
footer{color:var(--muted);font-size:14px;text-align:center;padding:0 20px 32px}
`;

const page = () => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Shared record · FamilyVault</title>
<link rel="stylesheet" href="/s/assets/viewer.css"></head>
<body><header><span class="logo">FV</span>FamilyVault</header>
<main id="app"><section class="card"><p class="muted">Opening the shared record on this device…</p></section></main>
<footer>Opened on your device with the key in your link. FamilyVault cannot read this record.</footer>
<script src="/s/assets/viewer.js"></script></body></html>`;

/** Browser page for outside-family links: /s/{linkId}#k=<key>. */
@Controller('s')
export class LinkViewerController {
  @Get('assets/viewer.js')
  @Public()
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  script() {
    return VIEWER_JS;
  }

  @Get('assets/viewer.css')
  @Public()
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  style() {
    return CSS;
  }

  @Get(':linkId')
  @Public()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', CSP)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'no-store')
  view(@Param('linkId') _linkId: string) {
    return page();
  }
}
