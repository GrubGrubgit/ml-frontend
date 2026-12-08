/* P1 VDP software renderer - freestanding C99, engine-owned shared Genesis HW.
 * Faithful port of device prototype r3out/render3_sp.py (packed + 20/line cap).
 * Contract: VDM-state-in -> W x 224 RGB-out, pixel-exact vs fork BlastEm path.
 * Gate: f600 exact 0; title 275 @ skull bbox; play 44; credits ~4329 (skew
 * floors), oracle PNGs cropped (0,9,320,224).
 * VERIFY(FORK) marks points to diff against fork scratch/blastem/vdp.c.
 * No libc needed by this header (caller provides arrays); harness does IO.
 */
#ifndef VDP_RENDER_H
#define VDP_RENDER_H
#include <stdint.h>
#define VDP_OUT_H 224
#define VDP_MAX_W 320
#define VDP_MAX_SPR_LINE 20
#define VDP_SPR_MAX 80
/* LEV tables, prototype-exact (three 8-entry LUTs, NOT one 14-table). */
static const uint8_t VDP_LEVN[8] = {0,49,87,119,146,174,206,255};
static const uint8_t VDP_LEVS[8] = {0,27,49,71,87,103,119,130};
static const uint8_t VDP_LEVH[8] = {130,146,157,174,190,206,228,255};
typedef struct {
  const uint8_t *vram; uint32_t vram_len;
  const uint8_t *cram_bytes;   /* raw LE bytes, 128 */
  const uint8_t *vsram_bytes;  /* raw LE bytes, vsram_words*2 */
  uint32_t vsram_words;
  uint8_t regs[24];
  int hsmode_ovr;   /* -1 = regs */
  int vsa_ovr, vsb_ovr, ha_ovr, hb_ovr;  /* -1 = table/vsram */
  int nowin;        /* 1 = force plane A (R3_NOWIN) */
  int only;         /* bitmask: 1=B 2=A 4=W 8=S ; default 15 */
} vdp_state;
typedef struct { uint8_t palN[64][3], palS[64][3], palH[64][3]; } vdp_pal;
static uint16_t vdp_w16be(const uint8_t *b, uint32_t o, uint32_t len) {
  if (o + 1 >= len) return 0;
  return (uint16_t)(((uint16_t)b[o] << 8) | b[o+1]);
}
static uint16_t vdp_w16le(const uint8_t *b, uint32_t o, uint32_t len) {
  if (o + 1 >= len) return 0;
  return (uint16_t)(((uint16_t)b[o+1] << 8) | b[o]);
}
static void vdp_build_pal(const vdp_state *s, vdp_pal *p) {
  for (int i = 0; i < 64; i++) {
    uint16_t w = vdp_w16le(s->cram_bytes, (uint32_t)i*2, 128);
    uint8_t rr = (uint8_t)((w >> 1) & 7), gg = (uint8_t)((w >> 5) & 7);
    uint8_t bb = (uint8_t)((w >> 9) & 7);
    p->palN[i][0]=VDP_LEVN[rr]; p->palN[i][1]=VDP_LEVN[gg]; p->palN[i][2]=VDP_LEVN[bb];
    p->palS[i][0]=VDP_LEVS[rr]; p->palS[i][1]=VDP_LEVS[gg]; p->palS[i][2]=VDP_LEVS[bb];
    p->palH[i][0]=VDP_LEVH[rr]; p->palH[i][1]=VDP_LEVH[gg]; p->palH[i][2]=VDP_LEVH[bb];
  }
}
/* tile pixel: packed chunky 4bpp hi-first, 32B per tile. */
static uint8_t vdp_tile_px(const vdp_state *s, uint32_t ti, uint8_t x, uint8_t y) {
  uint32_t addr = ti * 32u + (uint32_t)y * 4u + (x >> 1);
  uint8_t b = 0;
  if (addr < s->vram_len) b = s->vram[addr];
  if ((x & 1) == 0) return (b >> 4) & 15;
  return b & 15;
}
/* nametable entry pixel: e=BE word; returns color nibble (0=transparent). */
static uint8_t vdp_entry_px(const vdp_state *s, uint16_t e, uint8_t sx,
                            uint8_t row, uint8_t *index, uint8_t *pri) {
  uint16_t ti = e & 0x7FF;
  uint8_t tx = sx & 7, ty = row & 7;
  if (e & 0x800) tx = 7 - tx;
  if (e & 0x1000) ty = 7 - ty;
  *index = (uint8_t)(((e >> 13) & 3) * 16);
  *pri = (e & 0x8000) ? 1 : 0;
  if (ti >= 2048) return 0;
  return vdp_tile_px(s, ti, tx, ty);
}
/* Render one frame into rgb (H*W*3). Returns W (320 or 256). */
static int vdp_render(const vdp_state *s, const vdp_pal *pal, uint8_t *rgb) {
  uint8_t r12 = s->regs[12];
  int h40 = r12 & 1;
  int W = h40 ? 320 : 256;
  int H = VDP_OUT_H;
  int xo = h40 ? 0 : 32;
  int maxline = h40 ? 20 : 16;
  int pwsw = s->regs[16] & 3;
  int pw = (pwsw==0)?32:((pwsw==1)?64:128);
  int phsw = (s->regs[16] >> 4) & 3;
  int ph = (phsw==0)?32:((phsw==1)?64:128);
  int ppw = pw * 8, pph = ph * 8;
  uint32_t baseA = ((uint32_t)(s->regs[2] & 0x38)) << 10;
  uint32_t baseB = ((uint32_t)(s->regs[4] & 0x07)) << 13;
  uint32_t hsbase = ((uint32_t)(s->regs[13] & 0x3F)) << 10;
  uint32_t wbase = (((uint32_t)s->regs[3]) << 10) & (h40 ? 0xF000u : 0xF800u);
  uint8_t wh = s->regs[17], wv = s->regs[18];
  int nh = wh & 0x1F, nv = wv & 0x1F;
  int wl, wr, wt, wb;
  if (wh & 0x80) { wl = nh*2+2; wr = 42; } else { wl = 0; wr = (nh ? nh*2+2 : 0); }
  if (wv & 0x80) { wt = nv<<3; wb = 241; } else { wt = 0; wb = nv<<3; }
  int HL = (r12 & 0x08) ? 1 : 0;
  int bgidx = s->regs[7] & 0x3F;
  int hsmode = (s->hsmode_ovr >= 0) ? s->hsmode_ovr : (s->regs[11] & 3);
  int vs2cell = (s->regs[11] & 0x4) ? 1 : 0;
  uint32_t vslen = s->vsram_words * 2;
  int vsA_full = (s->vsa_ovr >= 0) ? s->vsa_ovr : vdp_w16le(s->vsram_bytes, 0, vslen);
  int vsB_full = (s->vsb_ovr >= 0) ? s->vsb_ovr : vdp_w16le(s->vsram_bytes, 2, vslen);
  int only = s->only ? s->only : 15;
  uint32_t vlen = s->vram_len ? s->vram_len : 65536;
  /* sprite table walk (prototype-exact field layout) */
  uint32_t sbase = ((uint32_t)(s->regs[5] & 0x7F)) << 9;
  int sy[80], sx_[80], sz_[80]; uint16_t se[80];
  int sn = 0, idx = 0;
  for (int seen = 0; seen < 80; seen++) {
    uint32_t o = (sbase + (uint32_t)idx * 8) % 65536;
    uint8_t lk = (o+3 < vlen) ? s->vram[(o+3)%65536] : 0;
    sy[sn] = vdp_w16be(s->vram, o, vlen) & 0x1FF;
    sz_[sn] = (o+2 < vlen) ? s->vram[(o+2)%65536] : 0;
    se[sn] = vdp_w16be(s->vram, o+4, vlen);
    sx_[sn] = vdp_w16be(s->vram, o+6, vlen) & 0x1FF;
    sn++;
    if (lk == 0) break;
    idx = lk & 0x7F;
  }
  /* per-line sprite lists (link order, capped) + sl0/sl1 pixel maps */
  static int16_t sl0[224][320], sl1[224][320];
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) { sl0[y][x] = -1; sl1[y][x] = -1; }
  int line_cnt[224];
  for (int y = 0; y < H; y++) line_cnt[y] = 0;
  for (int i = 0; i < sn; i++) {
    int yy = sy[i] - 128;
    int vh = (sz_[i] & 3) + 1;
    int y0 = yy < 0 ? 0 : yy, y1 = yy + vh*8 > H ? H : yy + vh*8;
    for (int Y = y0; Y < y1; Y++) {
      if (line_cnt[Y] >= maxline) continue;
      line_cnt[Y]++;
      uint16_t e = se[i];
      int vw = ((sz_[i] >> 2) & 3) + 1;
      int xx = sx_[i] - 128;
      int pb = (e >> 13) & 3, pri = (e >> 15) & 1;
      uint16_t ti = e & 0x7FF;
      for (int cx = 0; cx < vw; cx++) for (int cy = 0; cy < vh; cy++) {
        int acx = (e & 0x800) ? (vw-1-cx) : cx;
        int acy = (e & 0x1000) ? (vh-1-cy) : cy;
        uint32_t t2 = (uint32_t)ti + (uint32_t)acx * (uint32_t)vh + (uint32_t)acy;
        if (t2 >= 2048) continue;
        for (int py = 0; py < 8; py++) {
          int ay = (e & 0x1000) ? (7-py) : py;
          int YY = yy + cy*8 + py;
          if (YY != Y) continue;
          for (int qx = 0; qx < 8; qx++) {
            int ax = (e & 0x800) ? (7-qx) : qx;
            uint8_t c = vdp_tile_px(s, t2, (uint8_t)ax, (uint8_t)ay);
            if (!c) continue;
            int X = xx + cx*8 + qx - xo;
            if (X < 0 || X >= W) continue;
            int16_t v = (int16_t)(pb*16 + c);
            if (pri) { if (sl1[Y][X] < 0) sl1[Y][X] = v; }
            else { if (sl0[Y][X] < 0) sl0[Y][X] = v; }
          }
        }
      }
    }
  }
  /* raster */
  for (int Y = 0; Y < H; Y++) {
    int hidx = (hsmode == 3) ? Y : ((hsmode == 2) ? (Y >> 3) : 0);
    int ha = (s->ha_ovr >= 0) ? s->ha_ovr
      : vdp_w16be(s->vram, (hsbase + (uint32_t)hidx*4) % 65536, vlen);
    int hb = (s->hb_ovr >= 0) ? s->hb_ovr
      : vdp_w16be(s->vram, (hsbase + (uint32_t)hidx*4 + 2) % 65536, vlen);
    for (int cell = 0; cell < W / 8; cell++) {
      int col = cell + 2;
      int w = ((wl <= col) && (col < wr)) || ((wt <= Y) && (Y < wb));
      for (int q = 0; q < 8; q++) {
        int X = cell*8 + q, Xs = X + xo;
        int bop=0,aop=0; int bidx=0,aidx=0,bpr=0,apr=0;
        if (only & 1) {
          int sxx = (Xs - hb) & (ppw - 1);
          int vsr;
          if (!vs2cell) vsr = vsB_full;
          else { int p = ((cell >> 1) * 2) % 64; vsr = vdp_w16le(s->vsram_bytes, (uint32_t)((p+1)%64), vslen); }
          int row = (Y + vsr) & (pph - 1);
          uint16_t e = vdp_w16be(s->vram, (baseB + (uint32_t)((row>>3)*pw + (sxx>>3))*2)%65536, vlen);
          uint8_t ix, pr;
          uint8_t c = vdp_entry_px(s, e, (uint8_t)sxx, (uint8_t)row, &ix, &pr);
          bpr = pr;
          if (c) { bop = 1; bidx = ix + c; }
        }
        if (only & 2) {
          int useW = ((only & 4) && w && !s->nowin);
          uint16_t e; uint8_t ee_sx, ee_row;
          if (useW) {
            int stride = h40 ? 64 : 32;
            e = vdp_w16be(s->vram, (wbase + (uint32_t)((Y>>3)*stride + cell)*2) & 0xFFFF, vlen);
            ee_sx = (uint8_t)Xs; ee_row = (uint8_t)Y;
          } else {
            int sxx = (Xs - ha) & (ppw - 1);
            int vsr;
            if (!vs2cell) vsr = vsA_full;
            else { int p = ((cell >> 1) * 2) % 64; vsr = vdp_w16le(s->vsram_bytes, (uint32_t)(p%64), vslen); }
            int row = (Y + vsr) & (pph - 1);
            e = vdp_w16be(s->vram, (baseA + (uint32_t)((row>>3)*pw + (sxx>>3))*2)%65536, vlen);
            ee_sx = (uint8_t)sxx; ee_row = (uint8_t)row;
          }
          uint8_t ix, pr;
          uint8_t c = vdp_entry_px(s, e, ee_sx, ee_row, &ix, &pr);
          apr = pr;
          if (c) { aop = 1; aidx = ix + c; }
        }
        int sop=0, sidx=0, spr=0;
        if (only & 8) {
          if (sl0[Y][X] >= 0) { sop = 1; sidx = sl0[Y][X]; spr = 0; }
          if (sl1[Y][X] >= 0) { sop = 1; sidx = sl1[Y][X]; spr = 1; }
        }
        int widx = bgidx;
        const uint8_t (*tab)[3] = pal->palN;
        if (!HL) {
          int wpr = 0;
          if (bop) { widx = bidx; wpr = bpr; }
          if (aop && apr >= wpr) { widx = aidx; wpr = apr; }
          if (sop && spr >= wpr) { widx = sidx; }
          tab = pal->palN;
        } else {
          int wpr = 0, inten;
          if (bop) { widx = bidx; wpr = bpr; }
          inten = bpr;
          if (aop && apr >= wpr) { widx = aidx; wpr = apr; }
          inten |= apr;
          if (sop && spr >= wpr) {
            int si = sidx & 0x3F;
            if (si == 0x3E) inten += 1;
            else if (si == 0x3F) inten = 0;
            else {
              widx = sidx; wpr = spr;
              if ((sidx & 0xF) == 0xE) inten = 2;
              else inten |= spr;
            }
          }
          tab = (inten == 2) ? pal->palH : ((inten == 0) ? pal->palS : pal->palN);
        }
        uint8_t *o = rgb + ((uint32_t)Y * (uint32_t)W + (uint32_t)X) * 3;
        o[0] = tab[widx][0]; o[1] = tab[widx][1]; o[2] = tab[widx][2];
      }
    }
  }
  return W;
}
#endif
