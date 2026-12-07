# SPEC — Mutant League frontend (DECIDED 2026-12-07 per owner answers; P0 builds on explicit go-ahead)

## 1. Goal
Play the statically recompiled Mutant League Hockey engine (mlh-recomp mega.c +
engine/ runtime) in any modern browser through a web frontend modeled on the
Blaster Master frontend (AiAgent/def7cmrvqe/frontend: SPEC.md + README.md studied
2026-12-07). Native port, NOT an emulator: the lifted C IS the game logic; the
frontend is its platform layer (frame timing in, video out, audio out, input in),
plus the MLPK asset pack the engine runs off. Same build runs desktop + mobile
browsers, installable PWA, Bridge WebView, Android WebView APK. Football becomes
the second hosted core later (PLAN amendment D); the shell hosts both.

## 2. Non-negotiables (inherited from BM)
- No ROM bytes in repo. User supplies their own Mutant League Hockey (USA, Europe)
  ROM locally (file picker / drag-drop). MLPK pack built in-page, cached in
  IndexedDB, version-keyed, wipeable. Nothing uploads anywhere.
- Modular vanilla ES modules, one concern per file under src/ (rom/pack/video/
  audio/input/ui). No engine logic in shells. window.ML agent surface for
  scripting/headless (start/stop/reset/pause/step/pad/screenshot/save/load/stats).
- Headless Chromium verification on device, zero-console-error gate, budgets
  (60fps phone, <100ms touch latency).

## 3. What forks from BM nearly verbatim (adapt, don't reinvent)
- Shell/app wiring (loader, pack status, start/stop/reset/pause, slots, status
  line, log view), prefs.js pattern (persisted settings), WebGL uploader +
  scaling (Integer/Fit/Fill/Stretch) + Nearest/Bilinear + fullscreen + FPS meter
  (guest resolution differs: 320x224 H40 / 256x224 H32, not 256x240).
- Replay = save/load by determinism (pad-log + fast-forward; proven by L2
  trajectory determinism). IndexedDB saves store.
- Tweaks panel pattern (tweaks.js: one-shot RAM writes + per-frame pins via host
  hook). ML cheat addresses TBD by RAM-map RE (L6 task, verified vs mega.c).
- PWA (manifest + sw.js) + Android APK tooling (android/apk_build.sh pattern).
- Editor route (#/editor) + enhancements menu as PLACEHOLDERS only: editor spec
  comes after (owner: hockey editor differs, non-platformer); enhancements spec
  comes before that work (owner: big game-changing engine mods). Both get target
  menu entries + stub routes + documented extension points, no fake function.

## 4. What is new for ML (design + build in L6)
- TWO players: PadBus per port (P1/P2), each OR-ing keyboard/touch/gamepad/agent
  sources assigned to that port. Gamepad: PER-DEVICE masks (BM ORs all pads into
  one) + assign-device-to-player UI (P1/P2/Unassigned), hotplug, reconnect,
  multiple simultaneous Bluetooth devices. Keyboard: two remappable maps + UI.
  Touch: P1-first layout (both orientations, multitouch), usable while P2 is on
  BT/keyboard.
- Genesis pad bits (12: U/D/L/R/A/B/C/X/Y/Z/Start/Mode) in the bus masks and the
  C contract (replaces NES 8-bit mask).
- C/JS contract for the PUMP engine (differs from BM bm_boot/NMI model): ML boot
  once (ROM+pack load, power-on state), step one video frame per call with
  (pad1,pad2) installed, exports: framebuffer ptr, audio stream, hash, snap,
  RAM R/W, frame counter. Frozen early in L6 (P0 spike proves determinism +
  render in-page before the shell builds on it).
- VDP software renderer (C, in wasm with the engine): planes A/B, window,
  sprites, CRAM palettes, scrolling, H40/H32, priority. (Engine has VDP STATE
  only — pixels are new L6 work, the biggest engine-side item.) DECIDED: C in
  wasm, no JS-pixel path. The renderer lives in engine/ as shared Genesis HW
  (both games); the frontend owns presentation only (WebGL upload + scaling).
- Audio: YM2612 FM (6ch + DAC) + PSG, sequenced by the Z80 driver. DECIDED:
  emulate both chips in C from the Z80 register stream, mix to PCM in wasm,
  play through WebAudio (same presentation split as BM). C-side PCM is a
  transport choice, not a sound redesign: game data stays FM/PSG, so song/voice
  tables remain editable; a register-event stream for JS synth stays a revisit
  hook only if per-channel editing/muting needs it. Synth lives in engine/ as
  shared Genesis HW (football reuses it); the frontend owns buffering/playback.
- MLPK builder/reader in-page (MLPK v1 format exists: pack/ repo): ROM picker,
  header/identity display, build/verify, version-checked load, IndexedDB cache.
- Cheats/tweaks address map (RAM-map RE task inside L6).
- Video/audio/input settings UI (scale, filter, fullscreen, volume, mute, key
  remaps, device assignment) — all persisted.

## 5. L6 build order (each green before the next begins)
- P0: C/JS contract spike (engine+renderer-stub in wasm, boot determinism K=40,
  pad-step, framebuffer non-blank) + audio approach decision.
- P1: VDP renderer to pixel-parity vs oracle captures.
- P2: audio path to audible + gap budget.
- P3: input (2-port bus, keyboard/touch/BT + assignment UI) + settings persist.
- P4: pack builder/reader + ROM loader + IDB + replay/save slots + tweaks map.
- P5: shell polish, PWA/APK, headless gates, editor/enhancement placeholders.
- Football as second core + editor spec + enhancements spec follow (owner-ordered).

## 6. Decided 2026-12-07 (owner answers in chat)
- D1 audio = C-side PCM (owner: Genesis has no PCM hardware — YM2612 FM + PSG
  driven by the Z80; PCM export keeps the game editable since FM/PSG data is
  untouched). Revisit hook: register-event stream only if per-channel edit/mute
  needs it.
- D2 renderer = C in wasm (owner: JS-pixel path dropped). Byte-exact,
  headless-testable, engine-owned.
- D3 editor + enhancements stay PLACEHOLDERS in L6 (owner: sure for now).
  Target menu entries + stub routes + documented extension points, no fake
  function. Editor spec after hockey ships; enhancements spec before that work
  (pre-football).
- Layer placement (owner: audio/renderer are shared HW, engine layer not
  finished): CORRECT — L5 to date is hockey-validated only (football is the
  second client that completes it). VDP renderer + YM2612/PSG synth are built
  in engine/ as shared Genesis HW; the frontend owns the thin pump adapter +
  presentation. WebGL + WebAudio ARE the presentation path, exactly like BM:
  C synthesizes pixels/audio in wasm, JS presents (WebGL texture upload +
  scaling/filter; WebAudio PCM buffering/playback). The closed Q1/Q2 were
  where synthesis lives, never whether to use WebGL/WebAudio.
- P0 gate: contract spike (boot determinism K=40, pad-step, framebuffer
  non-blank) + PCM playback proving the presentation split. No P0 build until
  the owner gives the explicit go-ahead on this decided SPEC.
