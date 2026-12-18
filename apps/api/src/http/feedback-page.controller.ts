import { Controller, Get, Header, HttpCode, HttpException, HttpStatus, Inject, NotFoundException, Post, Req } from '@nestjs/common';
import { timingSafeEqual, createHash } from 'node:crypto';
import type { Request } from 'express';
import { Public } from '../auth/auth.js';
import { CONFIG, type AppConfig } from '../config.js';
import { STORE, type Store } from '../store/store.js';

/**
 * Staff page to read tester feedback in a browser: /admin/feedback.
 * The page asks for the admin code (ADMIN_ACCESS_CODE) and sends it in a header to /admin/feedback/list.
 * Only on servers with an admin code set. Wrong codes are limited to 10 per 15 minutes per address.
 * Feedback text is tester-written, so the page only ever inserts it as text (never as HTML).
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const CSS = `
:root{--primary:#006B4F;--canvas:#FAFAF8;--surface:#fff;--ink:#17242D;--muted:#56645F;--line:#DCE4DE;--danger:#B42318;--gold:#FDF5E2;--on-gold:#6E4A00}
@media (prefers-color-scheme:dark){:root{--primary:#24A17E;--canvas:#0D1412;--surface:#151F1C;--ink:#ECF1F0;--muted:#A7B3B1;--line:#26332F;--danger:#F2766B;--gold:#2A2312;--on-gold:#F2C46B}}
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif}
header{padding:20px;display:flex;gap:10px;align-items:center;font-weight:600;max-width:900px;margin:0 auto}
header .logo{width:32px;height:32px;border-radius:8px;background:var(--primary);color:#fff;display:grid;place-items:center;font-size:14px}
main{max-width:900px;margin:0 auto;padding:0 20px 48px;display:grid;gap:12px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px 20px}
h1{font-size:24px;margin:0 0 4px}.muted{color:var(--muted)}.error{color:var(--danger)}
input,select,button{font:inherit;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink)}
button{background:var(--primary);color:#fff;border:0;font-weight:600;cursor:pointer}
form,.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.meta{display:flex;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--muted);margin-bottom:6px}
.kind{font-weight:600;padding:2px 8px;border-radius:999px;background:var(--gold);color:var(--on-gold);font-size:13px;text-transform:uppercase}
.kind.crash{background:var(--danger);color:#fff}
.msg{white-space:pre-wrap;word-break:break-word}
pre{white-space:pre-wrap;word-break:break-word;font-size:13px;color:var(--muted);margin:8px 0 0}
`;

const JS = `
(function(){
  var app=document.getElementById('app');
  var all=[];
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
  function login(msg){
    app.textContent='';
    var c=el('section','card');c.appendChild(el('h1',null,'Tester feedback'));
    c.appendChild(el('p','muted','Enter the staff admin code (the server\\u2019s ADMIN_ACCESS_CODE).'));
    var f=el('form');var i=el('input');i.type='password';i.placeholder='Admin code';i.autocomplete='current-password';i.required=true;
    var b=el('button',null,'Show feedback');b.type='submit';f.appendChild(i);f.appendChild(b);c.appendChild(f);
    if(msg)c.appendChild(el('p','error',msg));
    f.addEventListener('submit',function(e){e.preventDefault();load(i.value);});
    app.appendChild(c);i.focus();
  }
  function load(code){
    fetch('/admin/feedback/list',{method:'POST',headers:{'x-admin-code':code}}).then(function(r){
      if(r.status===401)return login('That code is not right.');
      if(r.status===429)return login('Too many wrong codes. Try again in 15 minutes.');
      if(!r.ok)return login('Could not load feedback ('+r.status+').');
      return r.json().then(function(list){sessionStorage.setItem('fv.adminCode',code);all=list;render();});
    }).catch(function(){login('Could not reach the server.');});
  }
  function render(){
    app.textContent='';
    var head=el('section','card');head.appendChild(el('h1',null,'Tester feedback'));
    var bar=el('div','bar');
    var sel=el('select');[['all','Everything'],['feedback','Feedback only'],['crash','Crashes only']].forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];sel.appendChild(op);});
    var q=el('input');q.placeholder='Search text';
    var again=el('button',null,'Refresh');
    var out=el('button',null,'Sign out');
    bar.appendChild(sel);bar.appendChild(q);bar.appendChild(again);bar.appendChild(out);head.appendChild(bar);
    var count=el('p','muted');head.appendChild(count);app.appendChild(head);
    var listBox=el('div');listBox.style.display='grid';listBox.style.gap='12px';app.appendChild(listBox);
    function draw(){
      listBox.textContent='';
      var kind=sel.value,text=q.value.toLowerCase();
      var shown=all.filter(function(f){
        if(kind==='crash'&&f.kind!=='crash')return false;
        if(kind==='feedback'&&f.kind==='crash')return false;
        return !text||(f.message+' '+(f.detail||'')+' '+(f.screen||'')).toLowerCase().indexOf(text)>=0;
      });
      count.textContent=shown.length+' of '+all.length+' (newest first, latest 200)';
      shown.forEach(function(f){
        var c=el('article','card');var m=el('div','meta');
        m.appendChild(el('span','kind'+(f.kind==='crash'?' crash':''),f.kind));
        m.appendChild(el('span',null,new Date(f.createdAt).toLocaleString()));
        if(f.account)m.appendChild(el('span',null,'tester '+f.account));
        if(f.screen)m.appendChild(el('span',null,f.screen));
        var a=f.app||{};var app_=[a.platform,a.os,a.version?'app '+a.version:null,a.build?'build '+a.build:null].filter(Boolean).join(' \\u00b7 ');
        if(app_)m.appendChild(el('span',null,app_));
        c.appendChild(m);c.appendChild(el('div','msg',f.message));
        if(f.detail)c.appendChild(el('pre',null,f.detail));
        listBox.appendChild(c);
      });
    }
    sel.addEventListener('change',draw);q.addEventListener('input',draw);
    again.addEventListener('click',function(){load(sessionStorage.getItem('fv.adminCode')||'');});
    out.addEventListener('click',function(){sessionStorage.removeItem('fv.adminCode');login();});
    draw();
  }
  var saved=sessionStorage.getItem('fv.adminCode');
  if(saved)load(saved);else login();
})();
`;

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Tester feedback · FamilyVault</title>
<link rel="stylesheet" href="/admin/feedback/page.css"></head>
<body><header><span class="logo">FV</span>FamilyVault · staff</header>
<main id="app"></main><script src="/admin/feedback/page.js"></script></body></html>`;

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

@Controller('admin/feedback')
export class FeedbackPageController {
  private readonly failures = new Map<string, { count: number; since: number }>();

  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** The staff code, or a 404 when this server has none (only test servers with DEV_AUTH have one). */
  private adminCode(): string {
    const auth = this.config.auth;
    if (auth.mode !== 'dev' || !auth.adminAccessCode) throw new NotFoundException();
    return auth.adminAccessCode;
  }
  private enabled() {
    this.adminCode();
  }

  @Get()
  @Public()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', CSP)
  @Header('Cache-Control', 'no-store')
  @Header('X-Frame-Options', 'DENY')
  @Header('Referrer-Policy', 'no-referrer')
  page() {
    this.enabled();
    return PAGE;
  }

  @Get('page.js')
  @Public()
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  script() {
    this.enabled();
    return JS;
  }

  @Get('page.css')
  @Public()
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  style() {
    this.enabled();
    return CSS;
  }

  @Post('list')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async list(@Req() req: Request) {
    const code = this.adminCode();
    // Fly's proxy puts the visitor's address in Fly-Client-IP; elsewhere use the socket address.
    const who = req.header('fly-client-ip') ?? req.ip ?? 'unknown';
    const now = Date.now();
    const f = this.failures.get(who);
    if (f && now - f.since > WINDOW_MS) this.failures.delete(who);
    if ((this.failures.get(who)?.count ?? 0) >= MAX_FAILURES) {
      throw new HttpException('Too many wrong codes. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const given = req.header('x-admin-code') ?? '';
    if (!sameSecret(given, code)) {
      const cur = this.failures.get(who) ?? { count: 0, since: now };
      this.failures.set(who, { count: cur.count + 1, since: cur.since });
      throw new HttpException('Wrong code.', HttpStatus.UNAUTHORIZED);
    }
    this.failures.delete(who);
    const rows = await this.store.listFeedback(200);
    return rows.map((r) => ({
      kind: r.kind,
      message: r.message,
      screen: r.screen,
      detail: r.detail,
      app: r.app,
      account: r.userId?.slice(0, 8) ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}

function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}
