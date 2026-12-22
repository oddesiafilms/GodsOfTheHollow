// Menus, settings and the touch-button layout editor.
import { DIFFICULTY } from './combat.js';
import { setSound, soundOn } from './audio.js';

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
};
export { store };

// Default touch layout: distance from the right and bottom screen edges, and size, in px
const DEFAULT_LAYOUT = {
  bAttack: { x: 26, y: 26, s: 122 }, bGuard: { x: 164, y: 30, s: 88 }, bDodge: { x: 42, y: 164, s: 88 },
  bFlame: { x: 156, y: 140, s: 76 }, bLock: { x: 244, y: 156, s: 58 }, bHeal: { x: 268, y: 54, s: 58 }, bUse: { x: 158, y: 236, s: 72 },
  bStab: { x: 50, y: 268, s: 76 },
};
const DIFF_NOTES = {
  story: 'Story: enemies hit softer, attacks wind up slower, the parry window is very generous.',
  warrior: 'Warrior: the intended balance.',
  ashborn: 'Ashborn: harder hits, faster enemies, tight parry timing.',
};

export class UI {
  constructor(game) {
    this.game = game; this.stack = [];
    this.layout = this.loadLayout(); this.applyLayout();
    // open/close sub-panels from any menu
    document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => this.open(b.dataset.open)));
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => this.closeTop()));
    $('startBtn').addEventListener('click', () => game.start());
    $('resumeBtn').addEventListener('click', () => game.pause(false));
    $('restartBtn').addEventListener('click', () => { game.pause(false); game.restart(); });
    // settings
    const q = $('qualBtn'), d = $('diffBtn'), s = $('sndBtn'), v = $('vibBtn'), sens = $('sensSlider');
    q.textContent = game.quality === 'high' ? 'High' : 'Low';
    q.addEventListener('click', () => { game.quality = game.quality === 'high' ? 'low' : 'high'; store.set('goth.quality', game.quality); game.applyQuality(); q.textContent = game.quality === 'high' ? 'High' : 'Low'; });
    const sh = $('sharpBtn'); game.maxSharp = store.get('goth.sharp', 'standard') === 'max'; sh.textContent = game.maxSharp ? 'Max' : 'Standard'; game.setRes(); game.resize();
    sh.addEventListener('click', () => { game.maxSharp = !game.maxSharp; sh.textContent = game.maxSharp ? 'Max' : 'Standard'; store.set('goth.sharp', game.maxSharp ? 'max' : 'standard'); game.resScale = 1; game.setRes(); game.resize(); });
    const ao = $('aoBtn'); game.ao = store.get('goth.ao', 'off') === 'on'; ao.textContent = game.ao ? 'On' : 'Off'; game.applyAO();
    ao.addEventListener('click', () => { game.ao = !game.ao; ao.textContent = game.ao ? 'On' : 'Off'; store.set('goth.ao', game.ao ? 'on' : 'off'); game.applyAO(); });
    const showDiff = () => { d.textContent = game.diff.label; $('diffNote').textContent = DIFF_NOTES[game.diffKey]; };
    showDiff();
    d.addEventListener('click', () => {
      const keys = Object.keys(DIFFICULTY); game.diffKey = keys[(keys.indexOf(game.diffKey) + 1) % keys.length];
      game.diff = DIFFICULTY[game.diffKey]; store.set('goth.diff', game.diffKey); showDiff();
    });
    if (store.get('goth.sound', 'on') === 'off') setSound(false);
    s.textContent = soundOn() ? 'On' : 'Off';
    s.addEventListener('click', () => { setSound(!soundOn()); s.textContent = soundOn() ? 'On' : 'Off'; store.set('goth.sound', soundOn() ? 'on' : 'off'); });
    game.vibrate = store.get('goth.vib', 'on') === 'on';
    v.textContent = game.vibrate ? 'On' : 'Off';
    v.addEventListener('click', () => { game.vibrate = !game.vibrate; v.textContent = game.vibrate ? 'On' : 'Off'; store.set('goth.vib', game.vibrate ? 'on' : 'off'); if (game.vibrate) try { navigator.vibrate?.(30); } catch (e) { } });
    sens.value = store.get('goth.sens', '1'); game.input.sens = +sens.value;
    sens.addEventListener('input', () => { game.input.sens = +sens.value; store.set('goth.sens', sens.value); });
    $('editLayoutBtn').addEventListener('click', () => this.editLayout(true));
    $('layoutDone').addEventListener('click', () => this.editLayout(false));
    $('layoutReset').addEventListener('click', () => { this.layout = JSON.parse(JSON.stringify(DEFAULT_LAYOUT)); this.applyLayout(); this.saveLayout(); });
    $('sizeSlider').addEventListener('input', e => { if (!this.sel) return; const L = this.layout[this.sel]; L.s = DEFAULT_LAYOUT[this.sel].s * +e.target.value; this.applyLayout(); this.saveLayout(); });
    game.input.onSwipe = (a, x0, y0, x1, y1) => game.hud.swipeFx(x0, y0, x1, y1);
    addEventListener('resize', () => this.applyLayout());
  }

  open(id) {
    const el = $(id); el.classList.remove('hidden'); this.stack.push(id);
  }
  closeTop() { const id = this.stack.pop(); if (id) $(id).classList.add('hidden'); }
  closeAll() { while (this.stack.length) this.closeTop(); }
  get anyOpen() { return this.stack.length > 0; }

  loadLayout() {
    const base = JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
    try { const s = JSON.parse(store.get('goth.layout', 'null')); if (s) for (const k in base) if (s[k]) base[k] = s[k]; } catch (e) { }
    return base;
  }
  saveLayout() { store.set('goth.layout', JSON.stringify(this.layout)); }
  applyLayout() {
    // scale the whole cluster down a little on small screens
    const k = Math.min(1, Math.min(innerWidth, innerHeight) / 760);
    for (const id in this.layout) {
      const el = $(id), L = this.layout[id]; if (!el) continue;
      el.style.setProperty('--x', `calc(${L.x * k}px + env(safe-area-inset-right))`);
      el.style.setProperty('--y', `calc(${L.y * k}px + env(safe-area-inset-bottom))`);
      el.style.setProperty('--s', `${L.s * k}px`);
    }
    this.k = k;
  }

  // Drag buttons around and resize them. Gameplay input is ignored while editing.
  editLayout(on) {
    this.editing = on;
    document.body.classList.toggle('editing', on);
    $('layoutBar').classList.toggle('hidden', !on);
    $('touch').classList.remove('hidden');
    $('bUse').classList.toggle('hidden', !on);
    if (on) {
      this.closeAll(); $('pause').classList.add('hidden'); $('title').classList.add('hidden');
      this.game.input.blocked = true;
      if (!this._dragBound) this.bindDrag();
    } else {
      this.game.input.blocked = false; this.sel = null;
      document.querySelectorAll('.tbtn.sel').forEach(b => b.classList.remove('sel'));
      $('bUse').classList.add('hidden');
      if (this.game.mode === 'title') { $('title').classList.remove('hidden'); $('touch').classList.add('hidden'); }
      else if (this.game.mode === 'paused') $('pause').classList.remove('hidden');
    }
  }
  bindDrag() {
    this._dragBound = true;
    document.querySelectorAll('.tbtn').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        if (!this.editing) return;
        e.stopImmediatePropagation(); e.preventDefault();
        document.querySelectorAll('.tbtn.sel').forEach(b => b.classList.remove('sel'));
        btn.classList.add('sel'); this.sel = btn.id;
        $('sizeSlider').value = (this.layout[btn.id].s / DEFAULT_LAYOUT[btn.id].s).toFixed(2);
        const L = this.layout[btn.id], sx = e.clientX, sy = e.clientY, x0 = L.x, y0 = L.y;
        const move = ev => {
          L.x = Math.max(0, Math.min(innerWidth / this.k - L.s, x0 - (ev.clientX - sx) / this.k));
          L.y = Math.max(0, Math.min(innerHeight / this.k - L.s, y0 - (ev.clientY - sy) / this.k));
          this.applyLayout();
        };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); this.saveLayout(); };
        addEventListener('pointermove', move); addEventListener('pointerup', up);
      }, true);
    });
  }
}
