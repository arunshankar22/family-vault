import { Controller, Get, Header, HttpCode, Inject, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../auth/auth.js';
import { AdminGate, STAFF_CSP, STAFF_CSS } from './admin-gate.js';
import { STORE, type Store } from '../store/store.js';

/**
 * Staff page to read tester feedback in a browser: /admin/feedback.
 * The page asks for the admin code (ADMIN_ACCESS_CODE) and sends it in a header to /admin/feedback/list.
 * Only on servers with an admin code set. Wrong codes are limited to 10 per 15 minutes per address.
 * Feedback text is tester-written, so the page only ever inserts it as text (never as HTML).
 */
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
<body><header><span class="logo">FV</span>FamilyVault · staff<nav><a href="/admin/feedback">Feedback</a><a href="/admin/activity">Activity</a></nav></header>
<main id="app"></main><script src="/admin/feedback/page.js"></script></body></html>`;

@Controller('admin/feedback')
export class FeedbackPageController {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(AdminGate) private readonly gate: AdminGate,
  ) {}

  @Get()
  @Public()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', STAFF_CSP)
  @Header('Cache-Control', 'no-store')
  @Header('X-Frame-Options', 'DENY')
  @Header('Referrer-Policy', 'no-referrer')
  page() {
    this.gate.enabled();
    return PAGE;
  }

  @Get('page.js')
  @Public()
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  script() {
    this.gate.enabled();
    return JS;
  }

  @Get('page.css')
  @Public()
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  style() {
    this.gate.enabled();
    return STAFF_CSS;
  }

  @Post('list')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async list(@Req() req: Request) {
    this.gate.check(req);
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
