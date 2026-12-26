import { Body, Controller, Get, Header, HttpCode, Inject, Param, ParseIntPipe, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { FeedbackStatusUpdate } from '@familyvault/contract';
import type { Request, Response } from 'express';
import { Public } from '../auth/auth.js';
import { AdminGate, STAFF_CSP, STAFF_CSS, STAFF_NAV } from './admin-gate.js';
import { STORE, type Store } from '../store/store.js';
import { ContractBody } from '../contract/validation.js';
import { FeedbackService, staffEntry } from '../domain/feedback.service.js';
import { sendPicture } from './feedback.controller.js';

/**
 * Staff page to read tester feedback in a browser: /admin/feedback.
 * The page asks for the admin code (ADMIN_ACCESS_CODE) and sends it in a header to /admin/feedback/list.
 * Only on servers with an admin code set. Wrong codes are limited to 10 per 15 minutes per address.
 * Feedback text is tester-written, so the page only ever inserts it as text (never as HTML).
 * Staff set a status (Received, Planned, Shipped, Not right now) and a short note on each piece of
 * feedback; the tester sees both in the app (Settings > Your feedback) and gets a notification.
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
  var STATUS=[['received','Received'],['planned','Planned'],['shipped','Shipped in an update'],['not_now','Not right now']];
  function statusName(v){for(var i=0;i<STATUS.length;i++)if(STATUS[i][0]===v)return STATUS[i][1];return v;}
  function render(){
    app.textContent='';
    var head=el('section','card');head.appendChild(el('h1',null,'Tester feedback'));
    head.appendChild(el('p','muted','Set a status and a short note: the tester sees both in the app under Settings \u203a Your feedback, and gets a notification.'));
    var bar=el('div','bar');
    var sel=el('select');[['all','Everything'],['feedback','Feedback only'],['todo','Needs a reply'],['replied','Tester replied'],['crash','Crashes only']].forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];sel.appendChild(op);});
    var q=el('input');q.placeholder='Search text';
    var again=el('button',null,'Refresh');
    var out=el('button',null,'Sign out');
    bar.appendChild(sel);bar.appendChild(q);bar.appendChild(again);bar.appendChild(out);head.appendChild(bar);
    var count=el('p','muted');head.appendChild(count);app.appendChild(head);
    var listBox=el('div');listBox.className='list';app.appendChild(listBox);
    function editor(f,c){
      var box=el('div','reply');
      var row=el('div','bar');
      var st=el('select');STATUS.forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];st.appendChild(op);});st.value=f.status||'received';
      var save=el('button',null,'Save and tell the tester');
      row.appendChild(st);row.appendChild(save);
      var note=el('textarea');note.rows=2;note.maxLength=1000;note.placeholder='Short note for the tester (optional). For example: Thanks, we moved the check-in button to Home in this update.';note.value=f.note||'';
      var msg=el('p','muted');
      if(f.statusAt)msg.textContent='Last updated '+new Date(f.statusAt).toLocaleString();
      box.appendChild(note);box.appendChild(row);box.appendChild(msg);
      save.addEventListener('click',function(){
        save.disabled=true;msg.className='muted';msg.textContent='Saving\u2026';
        fetch('/admin/feedback/'+encodeURIComponent(f.id)+'/status',{method:'POST',headers:{'x-admin-code':sessionStorage.getItem('fv.adminCode')||'','content-type':'application/json'},body:JSON.stringify(note.value.trim()?{status:st.value,note:note.value.trim()}:{status:st.value})}).then(function(r){
          if(r.status===401)return login('Your admin code stopped working. Enter it again.');
          if(!r.ok)throw new Error('Could not save ('+r.status+').');
          return r.json().then(function(u){
            for(var i=0;i<all.length;i++)if(all[i].id===u.id)all[i]=u;
            msg.textContent='Saved. The tester will see \u201c'+statusName(u.status)+'\u201d'+(u.note?' and your note.':'.');
            save.disabled=false;
          });
        }).catch(function(e){msg.className='error';msg.textContent=e.message||'Could not reach the server.';save.disabled=false;});
      });
      c.appendChild(box);
    }
    // Pictures are fetched with the admin code, then shown from blob: URLs. Click one to open it full size.
    function pictures(f,c){
      var box=el('div','pics');
      for(var n=0;n<f.pictures;n++)(function(n){
        var a=el('a','pic');a.href='#';a.title='Open full size';a.appendChild(el('span','muted','Loading picture '+(n+1)+'\u2026'));box.appendChild(a);
        fetch('/admin/feedback/'+encodeURIComponent(f.id)+'/pictures/'+n,{method:'POST',headers:{'x-admin-code':sessionStorage.getItem('fv.adminCode')||''}}).then(function(r){
          if(!r.ok)throw new Error();return r.blob();
        }).then(function(b){
          var url=URL.createObjectURL(b);a.textContent='';var img=el('img');img.src=url;img.alt='Picture '+(n+1)+' from the tester';a.appendChild(img);
          a.addEventListener('click',function(e){e.preventDefault();window.open(url,'_blank','noopener');});
        }).catch(function(){a.textContent='';a.appendChild(el('span','error','Picture '+(n+1)+' could not be loaded'));});
      })(n);
      c.appendChild(box);
    }
    function draw(){
      listBox.textContent='';
      var kind=sel.value,text=q.value.toLowerCase();
      var shown=all.filter(function(f){
        if(kind==='crash'&&f.kind!=='crash')return false;
        if(kind!=='crash'&&kind!=='all'&&f.kind==='crash')return false;
        if(kind==='todo'&&(f.status!=='received'||f.note))return false;
        if(kind==='replied'&&!f.reply)return false;
        return !text||(f.message+' '+(f.detail||'')+' '+(f.screen||'')+' '+(f.note||'')+' '+(f.reply||'')).toLowerCase().indexOf(text)>=0;
      });
      var todo=all.filter(function(f){return f.kind!=='crash'&&f.status==='received'&&!f.note;}).length;
      count.textContent=shown.length+' of '+all.length+' (newest first, latest 200) \u00b7 '+todo+' waiting for a reply';
      shown.forEach(function(f){
        var c=el('article','card');var m=el('div','meta');
        m.appendChild(el('span','kind'+(f.kind==='crash'?' crash':''),f.kind));
        if(f.kind!=='crash')m.appendChild(el('span','status s-'+(f.status||'received'),statusName(f.status||'received')));
        m.appendChild(el('span',null,new Date(f.createdAt).toLocaleString()));
        if(f.account)m.appendChild(el('span',null,'tester '+f.account));
        if(f.screen)m.appendChild(el('span',null,f.screen));
        var a=f.app||{};var app_=[a.platform,a.os,a.version?'app '+a.version:null,a.build?'build '+a.build:null].filter(Boolean).join(' \u00b7 ');
        if(app_)m.appendChild(el('span',null,app_));
        c.appendChild(m);c.appendChild(el('div','msg',f.message));
        if(f.detail)c.appendChild(el('pre',null,f.detail));
        if(f.pictures)pictures(f,c);
        if(f.kind!=='crash'){
          if(f.reply){var r=el('div','tester-reply');r.appendChild(el('strong',null,'Tester replied'+(f.replyAt?' \u00b7 '+new Date(f.replyAt).toLocaleString():'')));r.appendChild(el('div','msg',f.reply));c.appendChild(r);}
          editor(f,c);
        }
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

const FEEDBACK_CSS = `
.list{display:grid;gap:12px}
.pics{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.pic{display:block;border:1px solid var(--line);border-radius:8px;overflow:hidden;padding:0;line-height:0}.pic img{display:block;max-height:220px;max-width:100%}.pic span{display:block;padding:8px 10px;font-size:14px;line-height:1.4;min-width:120px}
textarea{font:inherit;width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink);resize:vertical}
.reply{display:grid;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}.reply p{margin:0;font-size:14px}
button:disabled{opacity:.6;cursor:default}
.status{font-weight:600;padding:2px 8px;border-radius:999px;font-size:13px;border:1px solid var(--line)}
.s-planned{color:var(--primary);border-color:var(--primary)}.s-shipped{background:var(--primary);color:#fff;border-color:var(--primary)}.s-not_now{color:var(--muted)}
.tester-reply{margin-top:10px;padding:10px 12px;border-radius:8px;background:var(--gold);color:var(--on-gold)}.tester-reply .msg{color:var(--ink)}
`;

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Tester feedback · FamilyVault</title>
<link rel="stylesheet" href="/admin/feedback/page.css"></head>
<body><header><span class="logo">FV</span>FamilyVault · staff${STAFF_NAV}</header>
<main id="app"></main><script src="/admin/feedback/page.js"></script></body></html>`;

@Controller('admin/feedback')
export class FeedbackPageController {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(AdminGate) private readonly gate: AdminGate,
    @Inject(FeedbackService) private readonly feedback: FeedbackService,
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
    return STAFF_CSS + FEEDBACK_CSS;
  }

  @Post('list')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async list(@Req() req: Request) {
    this.gate.check(req);
    return (await this.store.listFeedback(200)).map(staffEntry);
  }

  /** One attached picture, for the page to show (it sends the admin code in a header, so this is a POST). */
  @Post(':feedbackId/pictures/:n')
  @Public()
  @HttpCode(200)
  async picture(
    @Req() req: Request,
    @Param('feedbackId', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('n', ParseIntPipe) n: number,
    @Res() res: Response,
  ) {
    this.gate.check(req);
    await sendPicture(this.store, id, n, res);
  }

  /** Sets the status and note from the page. The tester sees them in the app and gets a notification. */
  @Post(':feedbackId/status')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async setStatus(
    @Req() req: Request,
    @Param('feedbackId', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body(new ContractBody('FeedbackStatusUpdate')) body: FeedbackStatusUpdate,
  ) {
    this.gate.check(req);
    return staffEntry(await this.feedback.setStatus(id, body));
  }
}
