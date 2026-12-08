// ml_spike.c -- P0 contract spike adapter (freestanding wasm32, no libc).
// Wraps the vendored engine (mega.c unmodified; on-disk bytes frozen in
// build/vendor/) and proves the C/JS contract: boot(K) determinism, pad
// injection, framebuffer + audio export path. NOT the product adapter
// (P1 renderer + P2 synth replace the stub present/fill paths).
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <setjmp.h>

#undef setjmp
#undef longjmp
#define setjmp(b) (0)
__attribute__((import_module("env"), import_name("ml_exit"))) void ml_exit(void);
#define longjmp(b, v) ml_exit()

FILE *stderr = 0;
int fprintf(FILE *s, const char *f, ...) { (void)s; (void)f; return 0; }
int fputc(int c, FILE *s) { (void)c; (void)s; return c; }
FILE *fopen(const char *p, const char *m) { (void)p; (void)m; return 0; }
void abort(void) { __builtin_trap(); }
void free(void *p) { (void)p; }
void *malloc(size_t n) { (void)n; return 0; }
void *calloc(size_t a, size_t b) { (void)a; (void)b; return 0; }
void *memset(void *d, int c, size_t n) {
  unsigned char *p = (unsigned char *)d;
  while (n--) *p++ = (unsigned char)c;
  return d;
}
void *memcpy(void *d, const void *s, size_t n) {
  unsigned char *p = (unsigned char *)d;
  const unsigned char *q = (const unsigned char *)s;
  while (n--) *p++ = *q++;
  return d;
}
void *memmove(void *d, const void *s, size_t n) { return memcpy(d, s, n); }

#include "runtime.h"

static uint8_t ml_mem[1u << 24];
uint8_t *MEM;
cpu_t cpu;

#include "mega.c"
#include <vdp_render.h>

/* ---- contract exports (frozen at P0; product adapter keeps these names) ---- */
uint32_t ml_mem_ptr(void) { return (uint32_t)(uintptr_t)ml_mem; }
void ml_ram_wr(uint32_t addr, uint8_t v){ MEM[addr & 0xFFFFFFu] = v; }
uint8_t ml_ram_rd(uint32_t addr){ return MEM[addr & 0xFFFFFFu]; }

void ml_pad_th(int port, unsigned t0, unsigned t1) {
  pump_pad_set(port, (uint8_t)t0, (uint8_t)t1);
}
void ml_pad_th6(int port, unsigned t0, unsigned t1, unsigned ex) {
  pump_pad_set6(port, (uint8_t)t0, (uint8_t)t1, (uint8_t)ex);
}

#define ML_FBW 320
#define ML_FBH 224
static uint32_t ml_fb[ML_FBW * ML_FBH];
uint32_t ml_fb_ptr(void) { return (uint32_t)(uintptr_t)ml_fb; }
uint32_t ml_fb_w(void) { return ML_FBW; }
uint32_t ml_fb_h(void) { return ML_FBH; }

#define ML_PCM_N 735
static int16_t ml_pcm[ML_PCM_N];
uint32_t ml_audio_ptr(void) { return (uint32_t)(uintptr_t)ml_pcm; }
uint32_t ml_audio_n(void) { return ML_PCM_N; }
uint32_t ml_audio_rate(void) { return 44100; }

uint64_t ml_hash(void) {
  uint64_t h = 1469598103934665603ull;
  for (uint32_t i = 0; i < 65536u; i++) {
    h ^= (uint64_t)MEM[0xFF0000u + i];
    h *= 1099511628211ull;
  }
  for (int r = 0; r < 8; r++) {
    for (int k = 0; k < 4; k++) {
      h ^= (uint64_t)((cpu.D[r] >> (k * 8)) & 0xFFu); h *= 1099511628211ull;
      h ^= (uint64_t)((cpu.A[r] >> (k * 8)) & 0xFFu); h *= 1099511628211ull;
    }
  }
  h ^= (uint64_t)(cpu.PC & 0xFFu); h *= 1099511628211ull;
  h ^= (uint64_t)((cpu.PC >> 8) & 0xFFu); h *= 1099511628211ull;
  h ^= (uint64_t)((cpu.PC >> 16) & 0xFFu); h *= 1099511628211ull;
  h ^= (uint64_t)(cpu.SR & 0xFFu); h *= 1099511628211ull;
  h ^= (uint64_t)((cpu.SR >> 8) & 0xFFu); h *= 1099511628211ull;
  for (int k = 0; k < 4; k++) {
    h ^= (uint64_t)(((uint32_t)pump_frame >> (k * 8)) & 0xFFu);
    h *= 1099511628211ull;
  }
  return h;
}

__attribute__((import_module("env"), import_name("ml_frame"))) void ml_frame(long f);
static void ml_vblank(void){ ml_frame((long)pump_frame); F_13f96_vblank_handler(); }

void ml_boot(uint32_t frames) {
  MEM = ml_mem;
  memset(&cpu, 0, sizeof cpu);
  cpu.A[7] = RD32(0);
  cpu.SR = 0x2700;
  pump_enabled = 1;
  pump_vblank_fn = ml_vblank;
  pump_frame_limit = (long)frames;
  pump_jb_set = 1;
  F_200_reset();
}


void ml_present(void) {
  vdp_state s;
  memset(&s, 0, sizeof s);
  s.vram = pump_vram; s.vram_len = 0x10000u;
  static uint8_t le_cram[0x80], le_vsram[0x50];
  for (int i = 0; i < 0x40; i++) {
    le_cram[i*2] = pump_cram[i*2+1];
    le_cram[i*2+1] = pump_cram[i*2];
  }
  for (int i = 0; i < 0x28; i++) {
    le_vsram[i*2] = pump_vsram[i*2+1];
    le_vsram[i*2+1] = pump_vsram[i*2];
  }
  s.cram_bytes = le_cram;
  s.vsram_bytes = le_vsram; s.vsram_words = 40;
  for (int i = 0; i < 24; i++) s.regs[i] = (uint8_t)(vdp_reg[i] & 0xFFu);
  s.hsmode_ovr = -1; s.vsa_ovr = -1; s.vsb_ovr = -1; s.ha_ovr = -1;
  s.hb_ovr = -1;
  s.nowin = 0; s.only = 15;
  vdp_pal pal;
  vdp_build_pal(&s, &pal);
  static uint8_t rgb[224][320][3];
  int W = vdp_render(&s, &pal, &rgb[0][0][0]);
  int x0 = (ML_FBW - W) / 2;
  for (int y = 0; y < ML_FBH; y++)
    for (int x = 0; x < ML_FBW; x++) {
      uint32_t px;
      if (x < x0 || x >= x0 + W) px = 0xFF000000u;
      else {
        uint8_t *t = rgb[y][x - x0];
        px = 0xFF000000u | ((uint32_t)t[0] << 16) | ((uint32_t)t[1] << 8) | t[2];
      }
      ml_fb[y * ML_FBW + x] = px;
    }
}

long ml_frame_no(void){ return pump_frame; }

void ml_audio_fill(void) {
  static uint64_t aprev = 0;
  uint64_t cur = (uint64_t)pump_mclk();
  uint64_t span = cur - aprev;
  uint64_t nch = span / 900000ull;
  if (nch < 1) nch = 1;
  uint64_t i;
  for (i = 0; i < nch; i++) {
    uint64_t t0 = aprev + span * i / nch;
    uint64_t t1 = aprev + span * (i + 1) / nch;
    syn_render_frame(t0, t1, ml_pcm);
  }
  aprev = cur;
}
