// P6 node gate: debug helper purity (no DOM/wasm).
import { parseAddr, dumpMem, armFrameBreak, clearBreaks, armWatch, debugCheckBreak, debugStatus } from '../src/ui/debug.js';
let fails = 0;
const check = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n + (info ? ' ' + info : '')); if (!ok) fails++; };
check('addr-hex', parseAddr('FF0000') === 16711680);
check('addr-0x', parseAddr('0x100') === 256);
check('addr-ws', parseAddr('  FF00  ') === 65280);
check('addr-bad', parseAddr('xyz') === null && parseAddr('1000000') === null && parseAddr('') === null);
check('dump', dumpMem((x) => x & 255, 0, 16).indexOf('000000: 00 01 02 03') === 0);
check('dump-clip', dumpMem((x) => 65, 0, 300).split('\n').length === 16);
check('status', debugStatus().ready === true && debugStatus().tools.length === 4 && debugStatus().emulator === null);
clearBreaks();
check('nobreak', debugCheckBreak(null) === null);
const fake = { frame: () => 10, inst: { exports: { ml_ram_rd: (a) => 0 } } };
armFrameBreak(20);
check('prefire', debugCheckBreak(fake) === null);
fake.frame = () => 20;
check('fire', debugCheckBreak(fake) === 'frame 20');
check('oneshot', debugCheckBreak(fake) === null);
armWatch(80, 65);
const fake2 = { frame: () => 0, inst: { exports: { ml_ram_rd: (a) => (a === 80 ? 65 : 0) } } };
check('watchfire', debugCheckBreak(fake2) === 'watch 000050=41');
check('watchonce', debugCheckBreak(fake2) === null);
clearBreaks();
if (fails) { console.error('FAIL ' + fails); process.exit(1); }
console.log('DEBUG-OK');
