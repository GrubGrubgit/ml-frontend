// src/ui/debug.js -- recomp-core debug tools (PLAN L6 gate, hockey scope).
// Memory view, watches, frame breakpoint, state inspect. All reads go
// through the live wasm exports (ml_ram_rd/frame/hash); nothing is faked.
// Emulator-core coverage: none (no emulator core exists yet; debt 6).
// Per-tool core coverage is stated in debugStatus(), never silent.
export function debugStatus() {
  return { ready: true, core: 'recomp', emulator: null,
    tools: ['memview', 'watches', 'framebreak', 'state'] };
}
export function parseAddr(str) {
  if (str === null || str === undefined) return null;
  var s = String(str).replace(/^\s+|\s+$/g, '');
  if (!s) return null;
  var v;
  if (/^0[xX][0-9a-fA-F]+$/.test(s)) v = parseInt(s.slice(2), 16);
  else if (/^[0-9a-fA-F]+$/.test(s)) v = parseInt(s, 16);
  else if (/^[0-9]+$/.test(s)) v = parseInt(s, 10);
  else return null;
  if (!isFinite(v) || v < 0 || v > 16777215) return null;
  return v | 0;
}
function hex2(b) {
  var h = '0123456789ABCDEF';
  return h[(b >> 4) & 15] + h[b & 15];
}
function hex6(v) {
  var h = '0123456789ABCDEF', s = '';
  for (var i = 5; i >= 0; i--) s += h[(v >> (i * 4)) & 15];
  return s;
}
export function dumpMem(readFn, addr, len) {
  addr = addr | 0; len = len | 0;
  if (len < 1) len = 16;
  if (len > 256) len = 256;
  var lines = [], off = 0;
  while (off < len) {
    var a = addr + off;
    var row = hex6(a) + ':';
    var asc = '';
    var k = 0;
    while (k < 16 && off + k < len) {
      var b = readFn(a + k) & 255;
      row += ' ' + hex2(b);
      asc += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
      k++;
    }
    lines.push(row + '  ' + asc);
    off += 16;
  }
  return lines.join('\n');
}
var armedFrame = -1;
var armedWatch = null;
export function armFrameBreak(f) { armedFrame = (f | 0) < 0 ? -1 : (f | 0); }
export function clearBreaks() { armedFrame = -1; armedWatch = null; }
export function armWatch(addr, want) {
  addr = addr | 0; want = want & 255;
  if (addr < 0 || addr > 16777215) return false;
  armedWatch = { addr: addr, want: want };
  return true;
}
export function debugCheckBreak(host) {
  try {
    if (!host || !host.inst || !host.inst.exports) return null;
    var f = host.frame();
    if (armedFrame >= 0 && f >= armedFrame) {
      var hit = armedFrame;
      armedFrame = -1;
      return 'frame ' + hit;
    }
    if (armedWatch) {
      var ex = host.inst.exports;
      if (typeof ex.ml_ram_rd === 'function' && (ex.ml_ram_rd(armedWatch.addr) & 255) === armedWatch.want) {
        var w = armedWatch;
        armedWatch = null;
        return 'watch ' + hex6(w.addr) + '=' + hex2(w.want);
      }
    }
  } catch (e) {}
  return null;
}
export function openDebug(host, ctn) {
  if (!ctn) return debugStatus();
  ctn.innerHTML = '';
  var d = document.createElement('div');
  var lab = document.createElement('div');
  lab.textContent = 'recomp core only; emulator core: none yet (debt 6).';
  d.appendChild(lab);
  var row = document.createElement('div');
  var addrI = document.createElement('input');
  addrI.type = 'text'; addrI.value = 'FF0000'; addrI.size = 8;
  var goB = document.createElement('button');
  goB.textContent = 'Dump';
  var out = document.createElement('pre');
  out.textContent = 'boot first, then Dump.';
  goB.addEventListener('click', function () {
    var a = parseAddr(addrI.value);
    if (a === null) { out.textContent = 'bad address'; return; }
    try {
      var ex = host.inst.exports;
      out.textContent = dumpMem(function (x) { return ex.ml_ram_rd(x); }, a, 64);
    } catch (e) { out.textContent = 'read fail: ' + e.message; }
  });
  row.appendChild(addrI); row.appendChild(goB); d.appendChild(row);
  var fr = document.createElement('div');
  var fI = document.createElement('input');
  fI.type = 'number'; fI.value = '300'; fI.min = '0';
  var fB = document.createElement('button');
  fB.textContent = 'Break at frame';
  var cB = document.createElement('button');
  cB.textContent = 'Clear breaks';
  var st = document.createElement('div');
  st.textContent = 'no break armed';
  fB.addEventListener('click', function () {
    armFrameBreak(parseInt(fI.value, 10) || 0);
    st.textContent = 'armed frame ' + (parseInt(fI.value, 10) || 0);
  });
  cB.addEventListener('click', function () { clearBreaks(); st.textContent = 'breaks cleared'; });
  fr.appendChild(fI); fr.appendChild(fB); fr.appendChild(cB); fr.appendChild(st);
  d.appendChild(fr);
  var sv = document.createElement('div');
  var sB = document.createElement('button');
  sB.textContent = 'State now';
  var sO = document.createElement('pre');
  sO.textContent = '';
  sB.addEventListener('click', function () {
    try {
      var ms = (window.ML && window.ML.dual) ? window.ML.dual.masks() : [0, 0];
      sO.textContent = 'frame=' + host.frame() + ' hash=' + host.hash() + ' p1=' + ms[0] + ' p2=' + ms[1];
    } catch (e) { sO.textContent = 'state fail: ' + e.message; }
  });
  sv.appendChild(sB); sv.appendChild(sO); d.appendChild(sv);
  d.appendChild(out);
  ctn.appendChild(d);
  return debugStatus();
}
