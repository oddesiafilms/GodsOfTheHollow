import { sfx } from './audio.js';
// HUD and on-screen text.
import * as THREE from 'three';

const $ = id => document.getElementById(id);

export class HUD {
  constructor() {
    this.el = { hud: $('hud'), hp: $('hpFill'), hpLag: $('hpLag'), st: $('stFill'), fl: $('flFill'), pp: $('ppFill'), flask: $('flaskCount'),
      boss: $('bossBar'), bossName: $('bossName'), bossFill: $('bossFill'), bossLag: $('bossLag'), bossPost: $('bossPost'),
      prompt: $('prompt'), toast: $('toast'), caption: $('caption'), big: $('bigCard'), bigL1: $('bigL1'), bigL2: $('bigL2'), use: $('bUse') };
    this.flBtn = document.getElementById('bFlame'); this.mn = document.getElementById('moveName');
    this.swipes = 0;
    this.hpLag = 1; this.bossLagV = 1; this.toastT = 0; this.captionQ = []; this.captionT = 0; this.bigT = 0;
    // damage vignette
    this.vig = document.createElement('div');
    this.vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;transition:opacity .25s;background:radial-gradient(ellipse at center,transparent 55%,rgba(140,10,5,.55))';
    document.body.appendChild(this.vig);
    // near death: a slow red pulse at the edges and a heartbeat
    this.low = document.createElement('div');
    this.low.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;background:radial-gradient(ellipse at center,transparent 50%,rgba(110,6,3,.6))';
    document.body.appendChild(this.low); this.beatT = 0;
    // lock-on reticle and small target bar
    this.ret = document.createElement('div');
    this.ret.style.cssText = 'position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border:2px solid #f4d79a;border-radius:50%;box-shadow:0 0 8px #000;pointer-events:none;z-index:4;display:none';
    document.body.appendChild(this.ret);
    this.tbar = document.createElement('div');
    this.tbar.style.cssText = 'position:fixed;width:90px;margin-left:-45px;pointer-events:none;z-index:4;display:none';
    this.tbar.innerHTML = '<div style="height:5px;background:rgba(0,0,0,.6);margin-bottom:2px"><div class="h" style="height:100%;background:#a3281f;width:100%"></div></div><div style="height:3px;background:rgba(0,0,0,.6)"><div class="p" style="height:100%;background:#e0b44a;width:0%;margin:0 auto"></div></div>';
    document.body.appendChild(this.tbar);
    this.v = new THREE.Vector3();
  }
  show(on) { this.el.hud.classList.toggle('hidden', !on); }

  update(dt, game) {
    { const p = game.player, f = p && p.alive && game.mode !== 'title' ? Math.max(0, 1 - p.hp / (p.maxHp * 0.28)) : 0;
      this.beatT += dt * (1.1 + f * 0.7);
      const pulse = Math.pow(Math.max(0, Math.sin(this.beatT * Math.PI * 2)), 6);
      this.low.style.opacity = f > 0 ? Math.min(1, f * (0.6 + 0.6 * pulse)).toFixed(3) : '0';
      if (f > 0 && Math.floor(this.beatT) !== this._beatK) { this._beatK = Math.floor(this.beatT); sfx.heartbeat?.(f); } }
    const p = game.player, e = this.el;
    const hp = p.hp / p.maxHp;
    e.hp.style.width = (hp * 100) + '%';
    this.hpLag = hp > this.hpLag ? hp : Math.max(hp, this.hpLag - dt * 0.35);
    e.hpLag.style.width = (this.hpLag * 100) + '%';
    e.st.style.width = (Math.max(0, p.st) / p.maxSt * 100) + '%';
    e.fl.style.width = p.flame + '%';
    e.fl.parentElement.classList.toggle('ready', p.flame >= 100);
    e.fl.parentElement.classList.toggle('half', p.flame >= 50);
    if (this.flBtn) {
      this.flBtn.style.setProperty('--fl', (p.flame / 100).toFixed(3));
      this.flBtn.classList.toggle('half', p.flame >= 50 && p.flame < 100);
      this.flBtn.classList.toggle('full', p.flame >= 100);
    }
    e.pp.style.width = (p.post / p.maxPost * 100) + '%';
    e.pp.parentElement.classList.toggle('show', p.post > 2);
    e.flask.textContent = p.flasks;
    // boss
    const mini = game.mini && game.mini.alive && game.mini.engaged ? game.mini : null;
    const b = mini || game.boss;
    const showBoss = !!mini || (b && game.bossActive && b.state !== 'gone');
    if (showBoss && this._bossShown !== b) { this._bossShown = b; e.bossName.textContent = b.name; this.bossLagV = 1; }
    e.boss.classList.toggle('hidden', !showBoss);
    if (showBoss) {
      const v = Math.max(0, b.hp01);
      e.bossFill.style.width = (v * 100) + '%';
      this.bossLagV = Math.max(v, this.bossLagV - dt * 0.25); e.bossLag.style.width = (this.bossLagV * 100) + '%';
      e.bossPost.style.width = (b.post / b.maxPost * 100) + '%';
    }
    // lock reticle and target bar
    const t = game.lockTarget;
    if (t && t.alive) {
      this.v.copy(t.hitPoint()).project(game.camera);
      const x = (this.v.x * 0.5 + 0.5) * innerWidth, y = (-this.v.y * 0.5 + 0.5) * innerHeight;
      this.ret.style.display = this.v.z < 1 ? 'block' : 'none';
      this.ret.style.left = x + 'px'; this.ret.style.top = y + 'px';
      this.ret.style.borderColor = t.state === 'broken' ? '#ff5a2a' : '#f4d79a';
      if (!t.isBoss) {
        this.v.copy(t.pos).setY(t.rig.height + 0.35).project(game.camera);
        this.tbar.style.display = this.v.z < 1 ? 'block' : 'none';
        this.tbar.style.left = ((this.v.x * 0.5 + 0.5) * innerWidth) + 'px';
        this.tbar.style.top = ((-this.v.y * 0.5 + 0.5) * innerHeight) + 'px';
        this.tbar.querySelector('.h').style.width = (t.hp01 * 100) + '%';
        this.tbar.querySelector('.p').style.width = (t.post / t.maxPost * 100) + '%';
      } else this.tbar.style.display = 'none';
    } else { this.ret.style.display = 'none'; this.tbar.style.display = 'none'; }
    // timers
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) e.toast.classList.add('hidden'); }
    if (this.bigT > 0) { this.bigT -= dt; if (this.bigT <= 0) e.big.classList.add('hidden'); }
    if (this.captionT > 0) { this.captionT -= dt; if (this.captionT <= 0) this.nextCaption(); }
  }

  moveName(text) {
    const m = this.mn; m.textContent = text; m.classList.remove('show'); void m.offsetWidth; m.classList.add('show');
  }
  swipeFx(x0, y0, x1, y1) {
    const f = document.getElementById('swipeFx'), len = Math.hypot(x1 - x0, y1 - y0);
    f.style.left = x0 + 'px'; f.style.top = y0 + 'px'; f.style.height = len + 'px';
    f.style.transform = `rotate(${Math.atan2(x0 - x1, y1 - y0)}rad)`;
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    if (++this.swipes >= 3) document.getElementById('swipeHint').classList.add('gone');
  }
  toast(text, dur = 2.2) { const e = this.el.toast; e.textContent = text; e.classList.remove('hidden'); this.toastT = dur; }
  prompt(text, label = 'Rest') {
    const e = this.el.prompt;
    if (!text) { e.classList.add('hidden'); if (!document.body.classList.contains('editing')) this.el.use.classList.add('hidden'); return; }
    e.textContent = text; e.classList.remove('hidden'); this.el.use.classList.remove('hidden');
    const s = this.el.use.querySelector('span'); if (s.textContent !== label) s.textContent = label;
  }
  big(l1, l2 = '', cls = '', dur = 3.5) { const e = this.el; e.bigL1.textContent = l1; e.bigL2.textContent = l2; e.big.className = cls; this.bigT = dur; }
  damageFlash() { this.vig.style.opacity = 1; clearTimeout(this._vt); this._vt = setTimeout(() => this.vig.style.opacity = 0, 160); }
  say(lines) { this.captionQ.push(...lines); if (this.captionT <= 0) this.nextCaption(); }
  clearCaptions() { this.captionQ = []; this.captionT = 0; this.el.caption.classList.add('hidden'); }
  nextCaption() {
    const c = this.captionQ.shift(), e = this.el.caption;
    if (!c) { e.classList.add('hidden'); return; }
    e.innerHTML = (c.who ? `<span class="who">${c.who}</span>` : '') + c.text;
    e.classList.remove('hidden');
    this.captionT = c.dur || Math.max(2.8, c.text.length * 0.065);
  }
}
