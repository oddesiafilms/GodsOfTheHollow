// Unified input: touch (stick + buttons + camera drag), keyboard + mouse, and gamepad.
// Game code reads one snapshot per frame from input.poll().

const BUTTONS = ['attack', 'stab', 'guard', 'dodge', 'flame', 'lock', 'heal', 'use', 'pause', 'swipeUp', 'swipeDown', 'swipeFwd', 'swipeBack', 'swipeLeft', 'swipeRight'];

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = {};        // action -> bool (any source)
    this.pressed = {};     // edge this frame
    this.released = {};
    this.src = { key: {}, touch: {}, pad: {} };
    this.move = { x: 0, y: 0 };
    this.cam = { x: 0, y: 0 };      // accumulated look delta (pixels-ish)
    this.touchMove = { x: 0, y: 0 };
    this.keys = new Set();
    this.usingTouch = false;
    this.padIndex = null;
    this.padPrev = {};
    this.lockSwipe = 0;             // -1 / +1 when the player flicks the camera while locked
    this.sens = 1;                  // camera sensitivity
    for (const b of BUTTONS) { this.held[b] = false; this.pressed[b] = false; this.released[b] = false; }
    this._bindKeyboard();
    this._bindTouch();
    window.addEventListener('gamepadconnected', e => { this.padIndex = e.gamepad.index; });
  }

  _set(source, action, down) {
    if (this.blocked && down) return;
    const map = this.src[source];
    if (!!map[action] === down) return;
    map[action] = down;
    const any = !!(this.src.key[action] || this.src.touch[action] || this.src.pad[action]);
    if (any && !this.held[action]) this.pressed[action] = true;
    if (!any && this.held[action]) this.released[action] = true;
    this.held[action] = any;
  }

  _bindKeyboard() {
    const kmap = { KeyJ: 'attack', KeyK: 'guard', Space: 'dodge', KeyF: 'flame', KeyL: 'lock', KeyR: 'heal', KeyE: 'use', Escape: 'pause', KeyP: 'pause', KeyQ: 'swipeUp', KeyZ: 'swipeDown', KeyU: 'stab', KeyI: 'stab' };
    window.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (kmap[e.code]) { this._set('key', kmap[e.code], true); e.preventDefault(); }
    });
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (kmap[e.code]) this._set('key', kmap[e.code], false);
    });
    // Mouse: left = attack, right = guard, drag with any button held = camera
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('mousedown', e => {
      if (this.usingTouch) return;
      if (e.button === 0) this._set('key', 'attack', true);
      if (e.button === 2) this._set('key', 'guard', true);
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 0) this._set('key', 'attack', false);
      if (e.button === 2) this._set('key', 'guard', false);
    });
    window.addEventListener('mousemove', e => {
      if (this.usingTouch) return;
      if (document.pointerLockElement === this.canvas || e.buttons) { this.cam.x += e.movementX * this.sens; this.cam.y += e.movementY * this.sens; }
    });
  }

  _bindTouch() {
    const zone = document.getElementById('stickZone');
    const base = document.getElementById('stickBase');
    const knob = document.getElementById('stickKnob');
    const R = 60;
    let stickId = null, sx = 0, sy = 0;
    zone.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      this.usingTouch = true;
      if (stickId !== null) return;
      stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
      base.style.left = sx + 'px'; base.style.top = sy + 'px';
      base.classList.remove('hidden');
      knob.style.transform = 'translate(0,0)';
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== stickId) return;
      let dx = e.clientX - sx, dy = e.clientY - sy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      this.touchMove.x = dx / R; this.touchMove.y = -dy / R;
    });
    const endStick = e => {
      if (e.pointerId !== stickId) return;
      stickId = null; this.touchMove.x = 0; this.touchMove.y = 0;
      base.classList.add('hidden');
    };
    zone.addEventListener('pointerup', endStick);
    zone.addEventListener('pointercancel', endStick);

    // Camera drag: any touch on the canvas outside stick zone and buttons
    const camTouches = new Map();
    this.canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      this.usingTouch = true;
      camTouches.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), sx: e.clientX, sy: e.clientY, bx: 0, by: 0, live: false });
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', e => {
      const t = camTouches.get(e.pointerId);
      if (!t) return;
      const dx = (e.clientX - t.x) * 1.6 * this.sens, dy = (e.clientY - t.y) * 1.6 * this.sens;
      t.x = e.clientX; t.y = e.clientY;
      // hold back camera motion for the first moments so a quick swipe doesn't yank the view
      if (!t.live && performance.now() - t.t < 170) { t.bx += dx; t.by += dy; return; }
      if (!t.live) { t.live = true; this.cam.x += t.bx; this.cam.y += t.by; }
      this.cam.x += dx; this.cam.y += dy;
    });
    const endCam = e => {
      const t = camTouches.get(e.pointerId);
      if (!t) return;
      const dt = performance.now() - t.t, dx = e.clientX - t.sx, dy = e.clientY - t.sy;
      const swipe = dt < 320 && Math.hypot(dx, dy) > 55;
      // swipes on the open screen are dodges: back, forward (roll into a swing), left, right
      if (swipe) {
        const a = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'swipeFwd' : 'swipeBack') : (dx < 0 ? 'swipeLeft' : 'swipeRight');
        this.tap(a); this.onSwipe?.(a, t.sx, t.sy, e.clientX, e.clientY);
      } else if (!t.live) { this.cam.x += t.bx; this.cam.y += t.by; }
      camTouches.delete(e.pointerId);
    };
    this.canvas.addEventListener('pointerup', endCam);
    this.canvas.addEventListener('pointercancel', endCam);

    // Buttons
    document.querySelectorAll('.tbtn').forEach(btn => {
      const act = btn.dataset.act;
      const ids = new Set();
      let sw = null;   // swipe tracking on the Attack button
      btn.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        this.usingTouch = true;
        ids.add(e.pointerId); btn.setPointerCapture(e.pointerId);
        btn.classList.add('on'); this._set('touch', act, true);
        if (act === 'attack') sw = { x: e.clientX, y: e.clientY, t: performance.now(), done: false };
      });
      if (act === 'attack') btn.addEventListener('pointermove', e => {
        if (!sw || sw.done || !ids.has(e.pointerId)) return;
        const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
        if (performance.now() - sw.t < 380 && Math.abs(dy) > 42 && Math.abs(dy) > Math.abs(dx)) {
          sw.done = true; const a = dy < 0 ? 'swipeUp' : 'swipeDown';
          this.tap(a); this.onSwipe?.(a, sw.x, sw.y, e.clientX, e.clientY);
        }
      });
      const up = e => {
        if (!ids.has(e.pointerId)) return;
        ids.delete(e.pointerId);
        if (ids.size === 0) { btn.classList.remove('on'); this._set('touch', act, false); }
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    });
    document.getElementById('pauseBtn').addEventListener('pointerdown', e => {
      e.stopPropagation(); this._set('touch', 'pause', true); setTimeout(() => this._set('touch', 'pause', false), 50);
    });
  }

  _pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = this.padIndex !== null ? pads[this.padIndex] : null;
    if (!pad) for (const p of pads) if (p) { pad = p; this.padIndex = p.index; break; }
    if (!pad) return { x: 0, y: 0 };
    const b = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const ax = i => { const v = pad.axes[i] || 0; return Math.abs(v) < 0.15 ? 0 : v; };
    // Standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 9 start, 11 R3
    this._set('pad', 'attack', b(5) || b(7));
    this._set('pad', 'guard', b(4) || b(6));
    this._set('pad', 'dodge', b(1) || b(0));
    this._set('pad', 'flame', b(3));
    this._set('pad', 'heal', b(2));
    this._set('pad', 'stab', b(11) || b(12));
    this._set('pad', 'lock', b(11));
    this._set('pad', 'use', b(15));
    this._set('pad', 'swipeUp', b(12));
    this._set('pad', 'swipeDown', b(13));
    this._set('pad', 'pause', b(9));
    const rx = ax(2), ry = ax(3);
    this.cam.x += rx * 14; this.cam.y += ry * 10;
    if (this._padFlick === undefined) this._padFlick = 0;
    if (Math.abs(rx) > 0.85 && this._padFlick === 0) { this.lockSwipe = Math.sign(rx); this._padFlick = 1; }
    if (Math.abs(rx) < 0.4) this._padFlick = 0;
    return { x: ax(0), y: -ax(1) };
  }

  poll() {
    const pad = this._pollPad();
    let kx = 0, ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky -= 1;
    let mx = kx + pad.x + this.touchMove.x, my = ky + pad.y + this.touchMove.y;
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    const snap = {
      move: { x: mx, y: my },
      cam: { x: this.cam.x, y: this.cam.y },
      held: { ...this.held }, pressed: { ...this.pressed }, released: { ...this.released },
      lockSwipe: this.lockSwipe,
    };
    this.cam.x = 0; this.cam.y = 0; this.lockSwipe = 0;
    for (const b of BUTTONS) { this.pressed[b] = false; this.released[b] = false; }
    return snap;
  }

  tap(a) { this._set('touch', a, true); this._set('touch', a, false); }

  // For automated tests
  inject(action, down) { this._set('key', action, down); }
}
