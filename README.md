# Gods of the Hollow

A dark-fantasy action RPG prototype. **Stage 1: the Causeway of Ash.**

Play in the browser: https://oddesiafilms.github.io/GodsOfTheHollow/

## What's in Stage 1
- An opening conversation with Wenna the ferrywoman, who explains the Fall and gives the objective (shown on screen)
- The Kingdom of Ash: a great stone causeway on arches across a burned gorge with a river of embers, from a ferry landing and ruined village to the walled capital on its hill; dead forests, mist, smoke, crows, two shrines
- The full sword system: 4-hit combo, charged heavy, directional attacks while locked on, block, parry (with a gold-glint cue) and perfect parry, dodge roll, stamina, posture breaks and three finisher variants, healing flasks
- Special moves: riposte, launcher + air combo + slam, dash stab, flip slam, backflip, side flip, vault over enemies, spin slash out of dodges, pause combo (Crescent Cleave), backstabs
- Ashen Arts: Ember Step (teleport behind and strike) and Cinder Cyclone (spinning fire)
- Enemies: Hollowed Footmen (shield blocks), Ash Hounds (unblockable pounce), and the Hollow Warden boss with two phases
- Touch controls, Bluetooth controller and keyboard

Characters are stand-in shapes; Stage 2 replaces them with Tripo models.

## Controls
| Action | Touch | Controller | Keyboard |
| --- | --- | --- | --- |
| Move / look | left side / drag right side | sticks | WASD / mouse drag |
| Attack (hold = heavy) | ATTACK | RB / RT | J or left click |
| Guard (tap = parry) | GUARD | LB / LT | K or right click |
| Dodge | DODGE | B / A | Space |
| Ashen Arts (tap / hold) | ARTS | Y | F |
| Dodge back / left / right | swipe the screen that way | B + stick | Space + stick |
| Rolling slash | swipe forward | | |
| Launcher or dash stab | swipe up on ATTACK | D-pad up | Q |
| Flip slam | swipe down on ATTACK | D-pad down | Z |
| Lock on (tap again: switch, hold: release) | LOCK | R3 | L |
| Heal | HEAL | X | R |
| Rest at shrine | REST | D-pad right | E |

## Code layout
`js/main.js` game flow and camera · `js/player.js` sword system · `js/enemies.js` enemy AI and the Warden ·
`js/combat.js` parry windows and difficulty · `js/rig.js` + `js/anims.js` stand-in characters and animation ·
`js/world.js` the causeway · `js/fx.js` effects · `js/audio.js` synthesized sound · `js/hud.js` interface · `js/ui.js` menus, settings and the button layout editor

Touch buttons can be moved and resized in Settings. Test URL options: `?nocap` skips the opening lines, `?boss` starts at the second shrine, `?touch` forces touch controls.

Three.js (MIT) is bundled in `vendor/three`; the Cinzel font (SIL Open Font License) in `fonts/`.
