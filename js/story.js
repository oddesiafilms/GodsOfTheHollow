// Story: Wenna on the ferry dock, the dialogue box, and the objective line.
import * as THREE from 'three';
import { dressRig } from './skin.js';
import { buildHumanoid, Animator } from './rig.js';
import { P, humanoidLoco } from './anims.js';
import { LAYOUT } from './world.js';
import { flatDist, yawTo, turnToward } from './combat.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id);

export const LINES = {
  opening: [
    'Easy. Don\'t stand too fast. You\'ve been asleep a long time. Longer than this ash has been falling.',
    'My name is Wenna. I run the ferry here. These days most of my passengers are dead, so you\'re a nice change.',
    'See that burned city across the gorge? That was the capital of the Kingdom of Ash. Everything you can see was once one empire.',
    'Then the First Flame went out. Nobody agrees why. The gods went silent, the kings turned into monsters, and the dead started getting back up.',
    'When it happened, the crown of the Ashen Throne shattered into seven Crown Shards, one for each kingdom. Return them to the Throne, the old stories say, and the Flame comes back.',
    'The first shard is somewhere in that city. The only way in is the causeway, and dead soldiers still guard it. Their captain most of all.',
    'There\'s something in you. A spark. I can see it glowing under your armour. Maybe that\'s why you woke up. Maybe that\'s why you\'re the one who can do this.',
    'Rest at the shrine flames along the way. If you fall, they\'ll bring you back. Now go. Cross the bridge.',
  ],
  again: [
    ['The causeway is the only way into the city. Mind the captain at the far end. He was stubborn even when he was alive.'],
    ['If you fall, the shrine brings you back. It brings them back too, so don\'t expect an empty bridge.'],
    ['Seven shards. Seven kingdoms. One of you. I\'ve seen worse odds. Not many.'],
  ],
  afterBoss: [
    'So the captain finally rests. I used to hear him from here, every night, for three hundred years.',
    'The gate is open now. The first shard is waiting somewhere in that city. Go on.',
  ],
};

export class Story {
  constructor(game) {
    this.game = game; this.active = false; this.againIdx = 0; this.time = 0;
    // Wenna: hooded robe, lantern in hand, no weapon
    const rig = this.rig = buildHumanoid({ helm: 'hood', weapon: 'none', armor: 0x3a3430, cloth: 0x2a2622, under: 0x1f1b18, trim: 0x6a5a40, capeColor: 0x2c2522, bulk: 0.92 });
    rig.root.traverse(o => { if (o.isMesh && o.material?.metalness > 0.5) { o.material = o.material.clone(); o.material.metalness = 0.1; o.material.roughness = 0.9; } });
    // long robe skirt over the legs
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 0.95, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 1, side: THREE.DoubleSide }));
    robe.position.y = -0.48; robe.castShadow = true; rig.J.hips.add(robe);
    const lantern = new THREE.Group(); lantern.position.set(0, -0.2, 0.05);
    lantern.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), new THREE.MeshBasicMaterial({ color: 0xffc070 })));
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 4), new THREE.MeshStandardMaterial({ color: 0x1a1410 })); cap.position.y = 0.16; cap.rotation.y = Math.PI / 4; lantern.add(cap);
    this.lampLight = new THREE.PointLight(0xffa050, 5, 9, 1.6); lantern.add(this.lampLight);
    rig.J.rHand.add(lantern);
    dressRig(rig, 'wenna', { height: 1.74, yaw: -Math.PI / 2 });   // the Tripo-made Wenna (her lantern hangs at her belt)
    this.anim = new Animator(rig);
    const W = LAYOUT.wenna;
    this.pos = new THREE.Vector3(W.x, 0, W.z); this.yaw = Math.PI + 0.6;
    rig.root.position.copy(this.pos); rig.root.rotation.y = this.yaw;
    game.scene.add(rig.root);
    game.world.obstacles.push({ x: W.x, z: W.z, r: 0.6 });
    this.pose = { ...P.relaxed, rSh: [-0.75, 0.2, 0.15], rEl: [-1.1, 0, 0], rHand: [1.6, 0, 0] };
    this.el = { box: $('dialog'), who: $('dlgWho'), text: $('dlgText'), next: $('dlgNext') };
    this.el.box.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.advance(); });
  }

  get near() { return flatDist(this.game.player.pos, this.pos) < 3.2; }

  // ---------- dialogue ----------
  talk(lines, onDone, who = 'WENNA GRAFT') {
    const g = this.game;
    this.lines = lines.slice(); this.onDone = onDone; this.who = who; this.active = true; this.idx = -1;
    g.player.setState('cutscene'); g.player.vel.set(0, 0, 0); g.lockTarget = null;
    g.hud.clearCaptions(); g.hud.prompt(null);
    document.body.classList.add('talking');
    this.el.box.classList.remove('hidden');
    this.advance();
  }
  advance() {
    if (!this.active) return;
    // first tap finishes the line being typed; the next moves on
    if (this.typing) { this.typing = false; this.el.text.textContent = this.full; this.el.next.classList.add('show'); return; }
    this.idx++;
    if (this.idx >= this.lines.length) return this.end();
    this.full = this.lines[this.idx]; this.shown = 0; this.typing = true;
    this.el.who.textContent = this.who; this.el.text.textContent = ''; this.el.next.classList.remove('show');
    sfx.glint();
  }
  end() {
    this.active = false; this.el.box.classList.add('hidden'); document.body.classList.remove('talking');
    const p = this.game.player; p.setState('move'); p.anim.stop(0.2); p.buffer = null;
    const cb = this.onDone; this.onDone = null; if (cb) cb();
  }
  talkAgain() {
    const g = this.game;
    if (g.bossDefeated) return this.talk(LINES.afterBoss);
    const l = LINES.again[this.againIdx % LINES.again.length]; this.againIdx++;
    this.talk(l);
  }

  update(dt, inp) {
    this.time += dt;
    if (this.active) {
      if (inp.pressed.attack || inp.pressed.use || inp.pressed.dodge || inp.pressed.guard) this.advance();
      if (this.typing) {
        this.shown += dt * 55;
        const n = Math.min(this.full.length, Math.floor(this.shown));
        this.el.text.textContent = this.full.slice(0, n);
        if (n >= this.full.length) { this.typing = false; this.el.next.classList.add('show'); }
      }
    }
    // Wenna turns to face the player when they are close
    const p = this.game.player;
    if (flatDist(p.pos, this.pos) < 8) this.yaw = turnToward(this.yaw, yawTo(this.pos, p.pos), dt * 2.5);
    this.rig.root.rotation.y = this.yaw;
    const pose = humanoidLoco(0, 0, this.pose, null, this.time);
    if (this.active && !this.typing) pose.head = [0.05, 0, 0];
    if (this.active && this.typing) { pose.head = [Math.sin(this.time * 7) * 0.05, Math.sin(this.time * 2) * 0.08, 0]; pose.lSh = [-0.6 + Math.sin(this.time * 3) * 0.15, 0, -0.25]; pose.lEl = [-1.2, 0, 0]; }
    this.anim.update(dt, pose);
    this.lampLight.intensity = 5 * (0.9 + Math.sin(this.time * 11) * 0.06 + Math.sin(this.time * 17) * 0.04);
  }

  // over-the-shoulder framing of the conversation
  camera(cam, look, dt) {
    const p = this.game.player.pos, w = this.pos;
    const d = new THREE.Vector3(w.x - p.x, 0, w.z - p.z).normalize(), side = new THREE.Vector3(-d.z, 0, d.x);
    const want = p.clone().addScaledVector(d, -2.4).addScaledVector(side, 1.3).setY(1.9);
    cam.position.lerp(want, Math.min(1, dt * 3));
    look.lerp(p.clone().lerp(w, 0.7).setY(1.55), Math.min(1, dt * 4));
    cam.lookAt(look);
  }
}

export function setObjective(text) {
  const o = $('objective'), t = $('objText');
  if (!text) { o.classList.add('hidden'); return; }
  t.textContent = text; o.classList.remove('hidden');
  o.classList.remove('new'); void o.offsetWidth; o.classList.add('new');
}
