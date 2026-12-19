import { BadRequestException, Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../auth/auth.js';
import { ActivityService } from '../domain/activity.service.js';
import { AdminGate, STAFF_CSP, STAFF_CSS } from './admin-gate.js';

/**
 * Staff page for app usage in a browser: /admin/activity (same admin code as /admin/feedback).
 * Shows installs, sign-ins, active people, the most-visited screens and a timeline for each person.
 * Names are the person's own first name as given in the app; the page inserts everything as text.
 */
const CSS =
  STAFF_CSS +
  `
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 16px}
.tile b{display:block;font-size:28px;line-height:1.2}.tile span{font-size:13px;color:var(--muted)}
h2{font-size:18px;margin:0 0 8px}
.chart{position:relative;display:flex;align-items:flex-end;gap:2px;height:120px;border-bottom:1px solid var(--line);margin-top:8px}
.chart .col{flex:1;height:100%;display:flex;align-items:flex-end;cursor:default}
.chart .bar{width:100%;background:var(--primary);border-radius:4px 4px 0 0;min-height:0}
.chart .col:hover .bar{opacity:.75}
.axis{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:4px}
.tip{position:absolute;pointer-events:none;background:var(--ink);color:var(--canvas);font-size:13px;padding:4px 8px;border-radius:6px;white-space:nowrap;transform:translate(-50%,-110%);display:none}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:600}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
tr.click{cursor:pointer}tr.click:hover td{background:var(--canvas)}
.pill{font-size:12px;padding:1px 8px;border-radius:999px;background:var(--gold);color:var(--on-gold);font-weight:600}
.day{font-weight:600;margin:16px 0 4px}.ev{display:flex;gap:12px;padding:4px 0;font-size:14px}.ev time{color:var(--muted);min-width:64px;font-variant-numeric:tabular-nums}
details summary{cursor:pointer;color:var(--muted);font-size:14px;margin-top:8px}
a.back{color:var(--primary);cursor:pointer}
`;

const JS = `
(function(){
  var app=document.getElementById('app');
  var data=null;
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
  function code(){return sessionStorage.getItem('fv.adminCode')||'';}
  function post(path,body){return fetch(path,{method:'POST',headers:{'x-admin-code':code(),'content-type':'application/json'},body:JSON.stringify(body||{})});}
  function login(msg){
    app.textContent='';
    var c=el('section','card');c.appendChild(el('h1',null,'App activity'));
    c.appendChild(el('p','muted','Enter the staff admin code (the server\\u2019s ADMIN_ACCESS_CODE).'));
    var f=el('form');var i=el('input');i.type='password';i.placeholder='Admin code';i.autocomplete='current-password';i.required=true;
    var b=el('button',null,'Show activity');b.type='submit';f.appendChild(i);f.appendChild(b);c.appendChild(f);
    if(msg)c.appendChild(el('p','error',msg));
    f.addEventListener('submit',function(e){e.preventDefault();sessionStorage.setItem('fv.adminCode',i.value);load();});
    app.appendChild(c);i.focus();
  }
  function failed(r){
    if(r.status===401){sessionStorage.removeItem('fv.adminCode');login('That code is not right.');return true;}
    if(r.status===429){login('Too many wrong codes. Try again in 15 minutes.');return true;}
    if(!r.ok){login('Could not load activity ('+r.status+').');return true;}
    return false;
  }
  function load(){
    post('/admin/activity/summary',{tzOffsetMinutes:new Date().getTimezoneOffset()}).then(function(r){
      if(failed(r))return;
      return r.json().then(function(d){data=d;render();});
    }).catch(function(){login('Could not reach the server.');});
  }
  function who(u){return (u.name||'No name')+' \\u00b7 '+u.short;}
  function screenLabel(s){
    var parts=String(s||'').split('/').filter(function(p){return p&&p.charAt(0)!=='(';}).map(function(p){return p.charAt(0)==='['?'\\u2026':p.replace(/-/g,' ');});
    if(!parts.length)return 'Start';
    var t=parts.join(' \\u203a ');return t.charAt(0).toUpperCase()+t.slice(1);
  }
  var methods={google:'Google',apple:'Apple',microsoft:'Microsoft',test:'Test sign-in'};
  function method(m){return methods[m]||m||'';}
  function when(iso){return iso?new Date(iso).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}):'\\u2014';}
  function dayLabel(d){return new Date(d+'T00:00:00').toLocaleDateString([], {day:'numeric',month:'short'});}
  function chart(card,title,key,noun){
    card.appendChild(el('h2',null,title));
    var box=el('div','chart');var tip=el('div','tip');box.appendChild(tip);
    var max=Math.max.apply(null,data.days.map(function(d){return d[key];}).concat([1]));
    data.days.forEach(function(d){
      var col=el('div','col');var bar=el('div','bar');bar.style.height=(d[key]/max*100)+'%';col.appendChild(bar);
      col.addEventListener('mouseenter',function(){tip.textContent=dayLabel(d.date)+': '+d[key]+' '+noun;tip.style.display='block';tip.style.left=(col.offsetLeft+col.offsetWidth/2)+'px';tip.style.top=Math.min(box.offsetHeight-bar.offsetHeight,box.offsetHeight-8)+'px';});
      col.addEventListener('mouseleave',function(){tip.style.display='none';});
      box.appendChild(col);
    });
    card.appendChild(box);
    var ax=el('div','axis');ax.appendChild(el('span',null,dayLabel(data.days[0].date)));ax.appendChild(el('span',null,'max '+max));ax.appendChild(el('span',null,dayLabel(data.days[data.days.length-1].date)));card.appendChild(ax);
    var det=el('details');det.appendChild(el('summary',null,'Show as a table'));
    var t=el('table');var h=el('tr');h.appendChild(el('th',null,'Day'));var hn=el('th','n',noun);h.appendChild(hn);t.appendChild(h);
    data.days.slice().reverse().forEach(function(d){var r=el('tr');r.appendChild(el('td',null,dayLabel(d.date)));r.appendChild(el('td','n',String(d[key])));t.appendChild(r);});
    det.appendChild(t);card.appendChild(det);
  }
  function table(head,rows,onClick){
    var t=el('table');var h=el('tr');head.forEach(function(x){h.appendChild(el('th',x[1]||null,x[0]));});t.appendChild(h);
    rows.forEach(function(r){var tr=el('tr',onClick?'click':null);r.cells.forEach(function(c,i){tr.appendChild(el('td',head[i][1]||null,c));});if(onClick)tr.addEventListener('click',function(){onClick(r.item);});t.appendChild(tr);});
    return t;
  }
  function render(){
    app.textContent='';
    var head=el('section','card');head.appendChild(el('h1',null,'App activity'));
    head.appendChild(el('p','muted','Screens and times only, never what is in a vault. Kept for '+data.retentionDays+' days. Charts show the last '+data.summaryDays+' days.'));
    var bar=el('div','bar');var again=el('button',null,'Refresh');var out=el('button',null,'Sign out');bar.appendChild(again);bar.appendChild(out);head.appendChild(bar);
    again.addEventListener('click',load);out.addEventListener('click',function(){sessionStorage.removeItem('fv.adminCode');login();});
    app.appendChild(head);
    var T=data.totals;var tiles=el('section','tiles');
    [[T.installs,'installs'],[T.installsLast7,'new installs, last 7 days'],[T.accounts,'accounts'],[T.activeToday,'active, last 24 hours'],[T.activeLast7,'active, last 7 days'],[T.signInsLast7,'sign-ins, last 7 days']].forEach(function(x){var d=el('div','tile');d.appendChild(el('b',null,String(x[0])));d.appendChild(el('span',null,x[1]));tiles.appendChild(d);});
    app.appendChild(tiles);
    var c1=el('section','card');chart(c1,'Active people per day','activeUsers','people');app.appendChild(c1);
    var c2=el('section','card');chart(c2,'New installs per day','installs','installs');app.appendChild(c2);
    var cu=el('section','card');cu.appendChild(el('h2',null,'People'));cu.appendChild(el('p','muted','Select a person to see their timeline. Counts are for the last '+data.summaryDays+' days.'));
    cu.appendChild(table([['Name'],['Sign-in'],['Phone'],['Last active'],['Sessions','n'],['Screens','n']],data.users.map(function(u){return {item:u,cells:[who(u),method(u.method),[u.platform,u.version?'v'+u.version:null].filter(Boolean).join(' ')||'\\u2014',when(u.lastActive),String(u.sessions),String(u.screens)]};}),timeline));
    app.appendChild(cu);
    var cs=el('section','card');cs.appendChild(el('h2',null,'Most visited screens'));
    cs.appendChild(table([['Screen'],['Route'],['Visits','n'],['People','n']],data.screens.slice(0,40).map(function(s){return {cells:[screenLabel(s.name),s.name,String(s.visits),String(s.users)]};})));
    app.appendChild(cs);
    var ci=el('section','card');ci.appendChild(el('h2',null,'Recent sign-ins'));
    ci.appendChild(table([['When'],['Name'],['Method'],['Phone']],data.recentSignIns.map(function(s){return {item:{id:s.userId,short:s.short,name:s.name},cells:[when(s.at),(s.name||'No name')+' \\u00b7 '+s.short,method(s.method),s.platform||'\\u2014']};}),timeline));
    app.appendChild(ci);
    var cp=el('section','card');cp.appendChild(el('h2',null,'Phones and app versions'));
    cp.appendChild(table([['Phone'],['Installs','n']],data.platforms.map(function(p){return {cells:[p.name,String(p.n)]};})));
    cp.appendChild(table([['App version'],['Installs','n']],data.versions.map(function(p){return {cells:[p.name,String(p.n)]};})));
    app.appendChild(cp);
  }
  function timeline(u){
    post('/admin/activity/user/'+encodeURIComponent(u.id)).then(function(r){
      if(failed(r))return;
      return r.json().then(function(events){
        app.textContent='';
        var c=el('section','card');var back=el('a','back','\\u2190 All activity');back.href='#';back.addEventListener('click',function(ev){ev.preventDefault();render();});c.appendChild(back);
        c.appendChild(el('h1',null,u.name||'No name'));
        c.appendChild(el('p','muted','Account '+u.short+(u.method?' \\u00b7 '+method(u.method):'')+'. Newest first, up to 1,000 events.'));
        if(!events.length)c.appendChild(el('p','muted','No activity recorded yet.'));
        var lastDay='';
        events.forEach(function(e){
          var d=new Date(e.at);var day=d.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'});
          if(day!==lastDay){c.appendChild(el('div','day',day));lastDay=day;}
          var row=el('div','ev');row.appendChild(el('time',null,d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})));
          var text=e.kind==='screen'?screenLabel(e.name):e.kind==='sign_in'?'Signed in \\u00b7 '+method(e.name):'Opened the app';
          var t=el('span',null,text);row.appendChild(t);
          if(e.kind!=='screen')row.appendChild(el('span','pill',e.kind==='sign_in'?'sign-in':'session'));
          c.appendChild(row);
        });
        app.appendChild(c);window.scrollTo(0,0);
      });
    }).catch(function(){login('Could not reach the server.');});
  }
  if(code())load();else login();
})();
`;

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>App activity · FamilyVault</title>
<link rel="stylesheet" href="/admin/activity/page.css"></head>
<body><header><span class="logo">FV</span>FamilyVault · staff<nav><a href="/admin/feedback">Feedback</a><a href="/admin/activity">Activity</a></nav></header>
<main id="app"></main><script src="/admin/activity/page.js"></script></body></html>`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('admin/activity')
export class ActivityPageController {
  constructor(
    @Inject(ActivityService) private readonly activity: ActivityService,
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

  @Post('summary')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async summary(@Req() req: Request, @Body() body: { tzOffsetMinutes?: unknown }) {
    this.gate.check(req);
    const tz = Number(body?.tzOffsetMinutes ?? 0);
    return this.activity.summary(Number.isFinite(tz) && Math.abs(tz) <= 14 * 60 ? tz : 0);
  }

  @Post('user/:id')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async user(@Req() req: Request, @Param('id') id: string) {
    this.gate.check(req);
    if (!UUID.test(id)) throw new BadRequestException('Unknown account.');
    return this.activity.timeline(id);
  }
}
