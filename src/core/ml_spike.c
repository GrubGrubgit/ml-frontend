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

/* ---- contract exports (frozen at P0; product adapter keeps these names) ---- */
uint32_t ml_mem_ptr(void) { return (uint32_t)(uintptr_t)ml_mem; }

void ml_pad_th(int port, unsigned t0, unsigned t1) {
  pump_pad_set(port, (uint8_t)t0, (uint8_t)t1);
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

void ml_boot(uint32_t frames) {
  MEM = ml_mem;
  memset(&cpu, 0, sizeof cpu);
  cpu.A[7] = RD32(0);
  cpu.SR = 0x2700;
  pump_enabled = 1;
  pump_vblank_fn = F_13f96_vblank_handler;
  pump_frame_limit = (long)frames;
  pump_jb_set = 1;
  F_200_reset();
}

void ml_present(void) {
  uint8_t fr = (uint8_t)(pump_frame & 0xFFu);
  for (uint32_t i = 0; i < (uint32_t)(ML_FBW * ML_FBH); i++) {
    uint8_t v = (uint8_t)(pump_vram[i & 0xFFFFu] + pump_cram[(i >> 3) & 0x7Fu] + fr + (i & 0xFFu));
    ml_fb[i] = 0xFF000000u | ((uint32_t)v * 0x010101u);
  }
}

void ml_audio_fill(void) {
  uint32_t ph = 0;
  int on = 1;
  for (uint32_t i = 0; i < ML_PCM_N; i++) {
    ph += 654u;
    int16_t s = (ph & 0x8000u) ? 12000 : -12000;
    ml_pcm[i] = on ? s : 0;
  }
}
