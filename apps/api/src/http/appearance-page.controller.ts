import { Body, Controller, Get, Header, HttpCode, Inject, Post, Req } from '@nestjs/common';
import type { Appearance } from '@familyvault/contract';
import type { Request } from 'express';
import { Public } from '../auth/auth.js';
import { ContractBody } from '../contract/validation.js';
import { STORE, type Store } from '../store/store.js';
import { AdminGate, STAFF_CSP, STAFF_CSS, STAFF_NAV } from './admin-gate.js';
import { currentLook, LOOK_KEY } from './appearance.controller.js';

/**
 * Staff page to switch the app's look for everyone: /admin/appearance (same admin code as the other
 * staff pages). Phones pick it up the next time the app opens. A person's own choice in Settings wins.
 */
const CSS =
  STAFF_CSS +
  `
fieldset{border:0;padding:0;margin:12px 0 0;display:grid;gap:12px}
label.look{display:flex;gap:12px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:14px 16px;cursor:pointer}
label.look b{display:block}
.swatch{display:flex;margin-left:auto;gap:4px}.swatch i{width:24px;height:24px;border-radius:6px;border:1px solid var(--line)}
.ink{background:#111}.paper{background:#fff}.green{background:#005B45}.gold{background:#FFC107}
button:disabled{opacity:.6;cursor:default}
`;

const JS = `
(function(){
  var app=document.getElementById('app');
  var LOOKS=[['mono','Black and white','Black text and buttons on white.',['ink','paper']],['emerald','Emerald and gold','The coloured look with green buttons.',['green','gold']]];
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
  function post(path,body){return fetch(path,{method:'POST',headers:{'x-admin-code':sessionStorage.getItem('fv.adminCode')||'','content-type':'application/json'},body:JSON.stringify(body||{})});}
  function login(msg){
    app.textContent='';
    var c=el('section','card');c.appendChild(el('h1',null,'App appearance'));
    c.appendChild(el('p','muted','Enter the staff admin code (the server\\u2019s ADMIN_ACCESS_CODE).'));
    var f=el('form');var i=el('input');i.type='password';i.placeholder='Admin code';i.autocomplete='current-password';i.required=true;
    var b=el('button',null,'Continue');b.type='submit';f.appendChild(i);f.appendChild(b);c.appendChild(f);
    if(msg)c.appendChild(el('p','error',msg));
    f.addEventListener('submit',function(e){e.preventDefault();sessionStorage.setItem('fv.adminCode',i.value);load();});
    app.appendChild(c);i.focus();
  }
  function failed(r){
    if(r.status===401){sessionStorage.removeItem('fv.adminCode');login('That code is not right.');return true;}
    if(r.status===429){login('Too many wrong codes. Try again in 15 minutes.');return true;}
    return false;
  }
  function load(){
    post('/admin/appearance/current').then(function(r){
      if(failed(r))return;
      if(!r.ok)return login('Could not load the setting ('+r.status+').');
      return r.json().then(function(a){render(a.look);});
    }).catch(function(){login('Could not reach the server.');});
  }
  function render(look){
    app.textContent='';
    var c=el('section','card');c.appendChild(el('h1',null,'App appearance'));
    c.appendChild(el('p','muted','Choose the look for everyone. Phones change the next time the app is opened. Anyone who picked their own look in Settings keeps it.'));
    var set=el('fieldset');var chosen=look;
    LOOKS.forEach(function(o){
      var l=el('label','look');var i=el('input');i.type='radio';i.name='look';i.value=o[0];i.checked=o[0]===look;
      i.addEventListener('change',function(){chosen=o[0];save.disabled=chosen===look;msg.textContent='';});
      var t=el('span');t.appendChild(el('b',null,o[1]));t.appendChild(el('span','muted',o[2]));
      var s=el('span','swatch');o[3].forEach(function(k){s.appendChild(el('i',k));});
      l.appendChild(i);l.appendChild(t);l.appendChild(s);set.appendChild(l);
    });
    c.appendChild(set);
    var bar=el('div','bar');var save=el('button',null,'Save for everyone');save.disabled=true;var msg=el('span','muted');
    bar.appendChild(save);bar.appendChild(msg);c.appendChild(el('p'));c.appendChild(bar);app.appendChild(c);
    save.addEventListener('click',function(){
      save.disabled=true;msg.className='muted';msg.textContent='Saving\\u2026';
      post('/admin/appearance',{look:chosen}).then(function(r){
        if(failed(r))return;
        if(!r.ok)throw new Error('Could not save ('+r.status+').');
        look=chosen;msg.textContent='Saved.';
      }).catch(function(e){msg.className='error';msg.textContent=e.message||'Could not reach the server.';save.disabled=false;});
    });
  }
  if(sessionStorage.getItem('fv.adminCode'))load();else login();
})();
`;

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>App appearance · FamilyVault</title>
<link rel="stylesheet" href="/admin/appearance/page.css"></head>
<body><header><span class="logo">FV</span>FamilyVault · staff${STAFF_NAV}</header>
<main id="app"></main><script src="/admin/appearance/page.js"></script></body></html>`;

@Controller('admin/appearance')
export class AppearancePageController {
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
    return CSS;
  }

  @Post('current')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async current(@Req() req: Request): Promise<Appearance> {
    this.gate.check(req);
    return { look: await currentLook(this.store) };
  }

  @Post()
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async save(@Req() req: Request, @Body(new ContractBody('Appearance')) body: Appearance): Promise<Appearance> {
    this.gate.check(req);
    await this.store.putSetting(LOOK_KEY, body.look);
    return { look: body.look };
  }
}
