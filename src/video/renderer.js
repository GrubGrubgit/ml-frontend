// src/video/renderer.js -- ML presentation: uploads the 320x224 RGBA guest
// framebuffer (VDP compositing already happened in the C adapter,
// oracle-verified P1) and presents it with scaling + filter modes.
// No game code; consumes video bytes only.
// Modes: scale integer|fit|fill|stretch, filter nearest|bilinear.
// WebGL when available (preserveDrawingBuffer for shot/readback),
// otherwise a 2D canvas fallback with identical rect/digest math.
var GW = 320, GH = 224;
var VW = 320, VH = 224, OX = 0, OY = 0;
var VS = "attribute vec2 p;attribute vec2 t;varying vec2 v_t;" +
  "void main(){v_t=t;gl_Position=vec4(p,0.0,1.0);}";
var FS = "precision mediump float;uniform sampler2D u_tex;varying vec2 v_t;" +
  "void main(){gl_FragColor=texture2D(u_tex,v_t);}";
function shader(gl, type, src) {
  var s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error("shader:" + gl.getShaderInfoLog(s));
  }
  return s;
}
function digestOf(rgba) {
  var h = 2166136261, i;
  for (i = 0; i < rgba.length; i++) { h ^= rgba[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
function rectFor(scale, dw, dh) {
  var rw = dw, rh = dh;
  if (scale === "stretch") { rw = dw; rh = dh; }
  else if (scale === "fit") { var s = Math.min(dw / VW, dh / VH); rw = Math.round(VW * s); rh = Math.round(VH * s); }
  else if (scale === "fill") { var s2 = Math.max(dw / VW, dh / VH); rw = Math.round(VW * s2); rh = Math.round(VH * s2); }
  else { var k = Math.max(1, Math.floor(Math.min(dw / VW, dh / VH))); rw = VW * k; rh = VH * k; }
  return { x: Math.round((dw - rw) / 2), y: Math.round((dh - rh) / 2), w: rw, h: rh };
}
function VideoGL(cv) {
  this.cv = cv;
  this.kind = "webgl";
  this.lost = false;
  this.onEvent = null;
  var self = this;
  cv.addEventListener("webglcontextlost", function (e) {
    try { e.preventDefault(); } catch (err) {}
    self.lost = true;
    if (self.onEvent) { try { self.onEvent("lost"); } catch (err2) {} }
  });
  cv.addEventListener("webglcontextrestored", function () {
    try { self.initGL(); } catch (err) {}
    self.lost = false;
    if (self.onEvent) { try { self.onEvent("restored"); } catch (err2) {} }
  });
  var gl = cv.getContext("webgl", { preserveDrawingBuffer: true, antialias: false, alpha: true, depth: false, stencil: false });
  if (!gl) throw new Error("no-webgl");
  this.gl = gl;
  this.initGL();
  this.scale = "integer";
  this.filter = "nearest";
  this.frames = 0;
  this.fpsT0 = 0;
  this.fps = 0;
  this.lastDigest = "0";
  this.applyFilter();
}
VideoGL.prototype.initGL = function () {
  var gl = this.gl;
  var prog = this.prog = gl.createProgram();
  gl.attachShader(prog, shader(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link:" + gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  var vb = this.vbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, OX / GW, OY / GH, 1, -1, (OX + VW) / GW, OY / GH, -1, 1, OX / GW, (OY + VH) / GH, 1, 1, (OX + VW) / GW, (OY + VH) / GH]), gl.STATIC_DRAW);
  var lp = gl.getAttribLocation(prog, "p"), lt = gl.getAttribLocation(prog, "t");
  gl.enableVertexAttribArray(lp);
  gl.enableVertexAttribArray(lt);
  gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 16, 0);
  gl.vertexAttribPointer(lt, 2, gl.FLOAT, false, 16, 8);
  this.lp = lp; this.lt = lt;
  var tex = this.tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(GW * GH * 4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  this.applyFilter();
};
VideoGL.prototype.applyFilter = function () {
  var gl = this.gl;
  var f = this.filter === "bilinear" ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
};
VideoGL.prototype.setMode = function (scale, filter) {
  if (scale) this.scale = scale;
  if (filter) { this.filter = filter; this.applyFilter(); }
};
VideoGL.prototype.resize = function (cssW, cssH, dpr) {
  var d = dpr || 1;
  this.cv.width = Math.max(1, Math.round(cssW * d));
  this.cv.height = Math.max(1, Math.round(cssH * d));
  this.cv.style.width = cssW + "px";
  this.cv.style.height = cssH + "px";
};
VideoGL.prototype.rect = function () {
  return rectFor(this.scale, this.cv.width, this.cv.height);
};
VideoGL.prototype.upload = function (rgba) {
  var gl = this.gl;
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW, GH, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  this.lastDigest = digestOf(rgba);
};
VideoGL.prototype.present = function () {
  var gl = this.gl, r = this.rect();
  gl.bindTexture(gl.TEXTURE_2D, this.tex);
  gl.useProgram(this.prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, this.vbuf);
  gl.enableVertexAttribArray(this.lp);
  gl.enableVertexAttribArray(this.lt);
  gl.vertexAttribPointer(this.lp, 2, gl.FLOAT, false, 16, 0);
  gl.vertexAttribPointer(this.lt, 2, gl.FLOAT, false, 16, 8);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.disable(gl.SCISSOR_TEST);
  gl.viewport(0, 0, this.cv.width, this.cv.height);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.viewport(r.x, r.y, r.w, r.h);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  this.frames++;
  var now = 0;
  try { now = performance.now(); } catch (e) { now = this.frames * 16; }
  if (!this.fpsT0) this.fpsT0 = now;
  else if (now - this.fpsT0 >= 1000) { this.fps = this.frames * 1000 / (now - this.fpsT0); this.frames = 0; this.fpsT0 = now; }
  return gl.getError();
};
VideoGL.prototype.enterFullscreen = function (el) {
  var t = el || this.cv;
  if (t.requestFullscreen) return t.requestFullscreen();
  return Promise.reject(new Error("no-fullscreen-api"));
};
function Video2D(cv) {
  this.cv = cv;
  this.kind = "2d";
  this.lost = false;
  this.onEvent = null;
  this.scale = "integer";
  this.filter = "nearest";
  this.frames = 0;
  this.fpsT0 = 0;
  this.fps = 0;
  this.lastDigest = "0";
  this.back = document.createElement("canvas");
  this.back.width = GW; this.back.height = GH;
  this.bx = this.back.getContext("2d");
  this.cx = cv.getContext("2d");
}
Video2D.prototype.setMode = function (scale, filter) {
  if (scale) this.scale = scale;
  if (filter) this.filter = filter;
};
Video2D.prototype.resize = function (cssW, cssH, dpr) {
  var d = dpr || 1;
  this.cv.width = Math.max(1, Math.round(cssW * d));
  this.cv.height = Math.max(1, Math.round(cssH * d));
  this.cv.style.width = cssW + "px";
  this.cv.style.height = cssH + "px";
};
Video2D.prototype.rect = function () {
  return rectFor(this.scale, this.cv.width, this.cv.height);
};
Video2D.prototype.upload = function (rgba) {
  var img = null;
  try { img = new ImageData(new Uint8ClampedArray(rgba), GW, GH); }
  catch (e) { img = this.bx.createImageData(GW, GH); img.data.set(new Uint8ClampedArray(rgba)); }
  this.bx.putImageData(img, 0, 0);
  this.lastDigest = digestOf(rgba);
};
Video2D.prototype.present = function () {
  var r = this.rect();
  this.cx.imageSmoothingEnabled = (this.filter === "bilinear");
  this.cx.fillStyle = "#000";
  this.cx.fillRect(0, 0, this.cv.width, this.cv.height);
  this.cx.drawImage(this.back, r.x, r.y, r.w, r.h);
  this.frames++;
  var now = 0;
  try { now = performance.now(); } catch (e) { now = this.frames * 16; }
  if (!this.fpsT0) this.fpsT0 = now;
  else if (now - this.fpsT0 >= 1000) { this.fps = this.frames * 1000 / (now - this.fpsT0); this.frames = 0; this.fpsT0 = now; }
  return 0;
};
Video2D.prototype.enterFullscreen = function (el) {
  var t = el || this.cv;
  if (t.requestFullscreen) return t.requestFullscreen();
  return Promise.reject(new Error("no-fullscreen-api"));
};
export function createRenderer(canvas) {
  try { return new VideoGL(canvas); }
  catch (e) { return new Video2D(canvas); }
}
export var ML_GUEST_W = GW, ML_GUEST_H = GH;
