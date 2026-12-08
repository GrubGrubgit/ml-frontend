/* P2 audio synth - clean-room YM2612 (OPN2) FM + SN76489 PSG.
 *
 * Engine-owned shared Genesis HW (mirrors device engine/synth.h; this copy
 * is the workspace source of truth until the device vendors it).
 *
 * Clean-room rules: no fork/ymfm code or data vendored. Only functional HW
 * facts are used (register map, address decode, timer periods, keycode
 * octave magic, 8 algorithm topologies, SSG-EG pattern behavior, PSG LFSR
 * shape). All tables are generated from math in src/synth_tables.h; EG
 * steps, detune, LFO depths are our own approximations tuned for the P2
 * gate (audible sane-level music, envelope-level agreement), NOT vendor
 * table copies.
 *
 * Clock facts (MCLK 53693175):
 *   YM2612 chip clock = MCLK/7; native FM sample = chip/144 = MCLK/1008.
 *   Z80 = MCLK/15; PSG clock = MCLK/240 (Z80/16).
 *   EG update = every 4th native sample.
 *   Output transport = 735 mono int16 @44100 per video frame (60 Hz).
 *
 * Usage:
 *   syn_init(); syn_reset();
 *   // on each bus write, stamp the current mclk:
 *   syn_ym68k(mclk, addr_off_0_3, val); // 68K A04000..A04003
 *   syn_psg_wr(mclk, val);              // PSG byte writes (odd C0001x)
 *   syn_ym_status(mclk);                // A04000 reads
 *   // at frame end:
 *   syn_render_frame(mclk_start, mclk_end, out735);
 */
#ifndef SYNTH_H
#define SYNTH_H

#include <stdint.h>
#include "synth_tables.h"

#define SYN_MCLK        53693175u
#define SYN_YM_DIV      7u
#define SYN_NATIVE_MCLK 1008u          /* 144 YM clocks * 7 */
#define SYN_EG_DIV      4u             /* EG tick every 4th native sample */
#define SYN_FRAME_OUT   735
#define SYN_OUT_RATE    44100
#define SYN_MAX_NATIVE  1024           /* > max natives/frame (~888) + margin */

#define SYN_YM_MASTER   0.18f
#define SYN_PSG_MASTER  0.25f

/* 20-bit phase accumulator; quadrant = bits 19..18, mag index = bits 17..8. */
#define SYN_PHASE_BITS  20u
#define SYN_PHASE_MASK  0xFFFFFu

typedef enum {
  SYN_EG_OFF = 0, SYN_EG_ATT, SYN_EG_DEC, SYN_EG_SUS, SYN_EG_REL
} syn_eg_state_t;

typedef struct {
  uint32_t phase;        /* 20-bit accumulator */
  int32_t  eg;           /* log-unit attenuation, 0 = loud, big = quiet */
  uint8_t  state;        /* syn_eg_state_t */
  uint8_t  keyon;        /* live key bit for this slot */
  uint8_t  ssg_inv;      /* SSG-EG inversion flag */
  uint8_t  ssg_hold;     /* latched at SSG-EG terminal point */
  /* cached register decode (refreshed on writes to this op) */
  uint8_t  mul, dt, rs, ar, d1r, d2r, sl, rr, ssg;
  uint8_t  am_en;
  int16_t  tl;           /* total level in log units (TL*32) */
  uint8_t  ksr;          /* KSR shift value */
  uint8_t  rate_att, rate_dec, rate_sus, rate_rel; /* effective 0..63 */
  int32_t  sus_level;    /* sustain target in log units */
  uint32_t step;         /* phase increment per native sample */
  int32_t  fb_hist[2];   /* op1 feedback history (modulation units) */
} syn_op_t;

typedef struct {
  uint16_t fnum;   /* 11-bit */
  uint8_t  block;  /* 3-bit */
  uint8_t  fb;     /* 3-bit */
  uint8_t  algo;   /* 3-bit */
  uint8_t  ams;    /* 2-bit */
  uint8_t  pms;    /* 3-bit */
  uint8_t  pan;    /* bits: L/R as 2-bit */
} syn_ch_t;

typedef struct {
  uint8_t  kind;   /* 0=ym-addr/data handled at push, 1=psg - unified below */
  uint64_t mclk;
  uint16_t a;      /* ym: part<<8 | reg | 0x200=psg marker */
  uint8_t  v;
} syn_ev_t;

typedef struct {
  /* YM register file: two parts of 256 */
  uint8_t  R[512];
  uint8_t  latch[2];
  uint8_t  status;        /* bits 1,0 = timer B/A flags */
  uint64_t busy_until;    /* mclk */
  uint64_t tmA_next, tmB_next;
  uint32_t tmA_per, tmB_per; /* in mclk, 0 = off */
  uint8_t  tmA_en, tmB_en, tmA_load, tmB_load;
  uint8_t  dac_en;
  uint8_t  dac_data;
  uint8_t  lfo_en, lfo_rate;
  uint32_t lfo_cnt;
  int32_t  lfo_pm;
  int32_t  lfo_am;
  syn_op_t op[24];         /* 6 ch * 4 slots (slot = op1..op4 order) */
  syn_ch_t ch[6];
  /* per-op block_freq override for ch3 multi-freq mode (slot-indexed) */
  uint16_t ch3_bf[4];
  uint8_t  ch3_mode;       /* 0 normal, else multi (1/3) or CSM (2) */
  /* PSG */
  uint16_t psg_cnt[4];     /* tone/noise countdowns in PSG clocks */
  uint16_t psg_per[4];     /* reload values (10-bit tones, noise rate) */
  uint8_t  psg_po[4];      /* tone output flip-flops (toggle on reload) */
  uint8_t  psg_vol[4];     /* 4-bit */
  uint8_t  psg_latch;      /* latched register */
  uint16_t psg_lfsr;       /* 16-bit noise shift register */
  uint8_t  psg_noise_mode; /* NF bits + tap bit */
  uint32_t psg_frac;       /* mclk/240 fractional carry */
  uint64_t psg_last;       /* last mclk advanced to */
  /* event FIFO */
  syn_ev_t ev[4096];
  uint32_t ev_w, ev_r;
  uint64_t now;            /* last drained mclk */
  uint32_t eg_tick;
  /* render work buffer (static, ~4KB) */
  int32_t  work[SYN_MAX_NATIVE];
} syn_t;

static syn_t SYN __attribute__((unused));

/* ---- small helpers (our own code) ---- */

/* octave-boundary magic: single bit of HW behavior, 16-entry fact. */
static const uint8_t SYN_KC_MAGIC[16] __attribute__((unused)) =
  { 0,0,0,0,0,0,0,1,0,1,1,1,1,1,1,1 };

/* block_freq (14-bit: block<<11|fnum) -> 5-bit keycode 0..31 */
static inline uint32_t syn_keycode(uint16_t bf) {
  uint32_t hi = (bf >> 10) & 0xFu;
  uint32_t lo = SYN_KC_MAGIC[(bf >> 7) & 0xFu];
  return ((hi << 1) | lo) & 0x1Fu;
}

static inline uint32_t syn_eff_rate(uint32_t raw, uint32_t ksr) {
  if (raw == 0) return 0;
  uint32_t r = raw + ksr;
  return r > 63 ? 63 : r;
}

/* sustain target in log units (256/doubling): SL15 maps past the floor. */
#define SYN_EG_FLOOR 6144
static inline int32_t syn_sus_level(uint8_t sl) {
  uint32_t s = sl;
  if (s == 15) s = 31;                /* 7936 > floor: silent */
  return (int32_t)(s << 8);         /* 6dB per SL step */
}

/* approximate detune in phase-step units (own formula, NOT vendor table).
 * DT bit2 = sign (1 = negative), DT&3 = magnitude class 0..3.
 * Scales with octave so low notes stay in tune. */
static inline int32_t syn_detune(uint8_t dt, uint32_t kc) {
  uint32_t m = dt & 3u;
  if (m == 0) return 0;
  uint32_t base = (kc >> 2) + 1;          /* 1..8 with octave */
  int32_t d = (int32_t)(m * m * base);    /* quadratic spread */
  return (dt & 4u) ? -d : d;
}

/* forward declarations */
static inline void syn_refresh_op(int ch, int slot);
static inline void syn_keyon_ch(int ch, uint8_t mask);
static inline void syn_drain(uint64_t target);

/* ---- init/reset ---- */

static inline void syn_init(void) {
  for (int i = 0; i < 512; i++) SYN.R[i] = 0;
  SYN.latch[0] = SYN.latch[1] = 0;
  SYN.status = 0;
  SYN.busy_until = 0;
  SYN.tmA_next = SYN.tmB_next = 0;
  SYN.tmA_per = SYN.tmB_per = 0;
  SYN.tmA_en = SYN.tmB_en = 0;
  SYN.tmA_load = SYN.tmB_load = 0;
  SYN.dac_en = 0; SYN.dac_data = 0;
  SYN.R[0xB4] = SYN.R[0xB5] = SYN.R[0xB6] = 0xC0;
  SYN.R[0x1B4] = SYN.R[0x1B5] = SYN.R[0x1B6] = 0xC0;
  SYN.lfo_en = 0; SYN.lfo_rate = 0;
  SYN.lfo_cnt = 0; SYN.lfo_pm = 0; SYN.lfo_am = 0;
  SYN.ch3_mode = 0;
  for (int i = 0; i < 4; i++) SYN.ch3_bf[i] = 0;
  for (int c = 0; c < 6; c++) {
    SYN.ch[c].fnum = 0; SYN.ch[c].block = 0;
    SYN.ch[c].fb = 0; SYN.ch[c].algo = 0;
    SYN.ch[c].ams = 0; SYN.ch[c].pms = 0; SYN.ch[c].pan = 3;
    for (int s = 0; s < 4; s++) {
      syn_op_t *o = &SYN.op[c * 4 + s];
      o->phase = 0; o->eg = SYN_EG_FLOOR; o->state = SYN_EG_OFF;
      o->keyon = 0; o->ssg_inv = 0; o->ssg_hold = 0;
      o->mul = 0; o->dt = 0; o->rs = 0; o->ar = 0;
      o->d1r = 0; o->d2r = 0; o->sl = 0; o->rr = 0; o->ssg = 0;
      o->am_en = 0; o->tl = 0; o->ksr = 0;
      o->rate_att = o->rate_dec = o->rate_sus = o->rate_rel = 0;
      o->sus_level = 0; o->step = 0;
      o->fb_hist[0] = o->fb_hist[1] = 0;
    }
  }
  /* PSG reset: periods max, volumes off, LFSR seeded */
  for (int i = 0; i < 4; i++) {
    SYN.psg_cnt[i] = 1; SYN.psg_per[i] = 1; SYN.psg_vol[i] = 15;
    SYN.psg_po[i] = 0;
  }
  SYN.psg_latch = 0;
  SYN.psg_lfsr = 0x8000u;
  SYN.psg_noise_mode = 0;
  SYN.psg_frac = 0;
  SYN.psg_last = 0;
  SYN.ev_w = SYN.ev_r = 0;
  SYN.now = 0;
  SYN.eg_tick = 0;
}

static inline void syn_reset(void) { syn_init(); }

/* ---- register decode ---- */

static inline void syn_push_ev(uint64_t mclk, uint16_t a, uint8_t v) {
  uint32_t n = (SYN.ev_w + 1) & 4095u;
  if (n == (SYN.ev_r & 4095u)) return;      /* drop on overflow (never in gate) */
  SYN.ev[SYN.ev_w & 4095u].kind = 0;
  SYN.ev[SYN.ev_w & 4095u].mclk = mclk;
  SYN.ev[SYN.ev_w & 4095u].a = a;
  SYN.ev[SYN.ev_w & 4095u].v = v;
  SYN.ev_w++;
}

/* 68K A04000+off (off 0..3): bit0 = data, bit1 = part2. */
static inline void syn_ym68k(uint64_t mclk, uint32_t off, uint8_t val) {
  uint32_t part = (off & 2u) ? 1u : 0u;
  if (off & 1u) syn_push_ev(mclk, (uint16_t)((part << 8) | SYN.latch[part]), val);
  else { SYN.latch[part] = val; }
}

/* Z80 4000..4003: same low-2-bit decode. */
static inline void syn_ymz80(uint64_t mclk, uint16_t addr, uint8_t val) {
  syn_ym68k(mclk, addr & 3u, val);
}

static inline void syn_psg_wr(uint64_t mclk, uint8_t val) {
  syn_push_ev(mclk, (uint16_t)(0x200 | val), val);
}

static inline uint8_t syn_ym_status(uint64_t mclk) {
  syn_drain(mclk);   /* status observes every write up to now */
  uint8_t s = SYN.status & 3u;
  if (mclk < SYN.busy_until) s |= 0x80u;
  return s;
}

/* refresh one operator's cached decode + phase step */
static inline void syn_refresh_op(int ch, int slot) {
  /* per-op register addresses: base + slot*4 + ch-part:
   * part0: ch 0..2 at 0x30+slot*4+ch; part1: ch 3..5 at 0x130+slot*4+(ch-3).
   * (slot order = op1..op4 as stored.) */
  uint32_t base = (ch < 3) ? 0u : 0x100u;
  uint32_t cc = (ch < 3) ? (uint32_t)ch : (uint32_t)(ch - 3);
  uint32_t a30 = base + 0x30u + (uint32_t)slot * 4u + cc;
  uint32_t a40 = base + 0x40u + (uint32_t)slot * 4u + cc;
  uint32_t a50 = base + 0x50u + (uint32_t)slot * 4u + cc;
  uint32_t a60 = base + 0x60u + (uint32_t)slot * 4u + cc;
  uint32_t a70 = base + 0x70u + (uint32_t)slot * 4u + cc;
  uint32_t a80 = base + 0x80u + (uint32_t)slot * 4u + cc;
  uint32_t a90 = base + 0x90u + (uint32_t)slot * 4u + cc;
  syn_op_t *o = &SYN.op[ch * 4 + slot];
  uint8_t r30 = SYN.R[a30], r40 = SYN.R[a40], r50 = SYN.R[a50];
  uint8_t r60 = SYN.R[a60], r70 = SYN.R[a70], r80 = SYN.R[a80], r90 = SYN.R[a90];
  o->mul = r30 & 15u;
  o->dt  = (r30 >> 4) & 7u;
  o->tl  = (int16_t)((r40 & 127u) * 32);   /* 0.75dB steps, 0..4064 log units */
  o->rs  = (r50 >> 6) & 3u;
  o->ar  = r50 & 31u;
  o->am_en = (r60 >> 7) & 1u;
  o->d1r = r60 & 31u;
  o->d2r = r70 & 31u;
  o->sl  = (r80 >> 4) & 15u;
  o->rr  = r80 & 15u;
  o->ssg = r90 & 15u;
  /* block_freq for this slot (ch3 multi mode overrides slots 0..2) */
  uint16_t bf;
  if (ch == 2 && SYN.ch3_mode != 0 && SYN.ch3_mode != 2 && slot < 3)
    bf = SYN.ch3_bf[slot];
  else if (ch == 2 && SYN.ch3_mode != 0 && SYN.ch3_mode != 2 && slot == 3)
    bf = SYN.ch3_bf[3];
  else
    bf = (uint16_t)(((uint16_t)SYN.ch[ch].block << 11) | SYN.ch[ch].fnum);
  uint32_t kc = syn_keycode(bf);
  o->ksr = (uint8_t)(kc >> (o->rs ^ 3u));
  o->rate_att = (uint8_t)syn_eff_rate((uint32_t)o->ar * 2u, o->ksr);
  o->rate_dec = (uint8_t)syn_eff_rate((uint32_t)o->d1r * 2u, o->ksr);
  o->rate_sus = (uint8_t)syn_eff_rate((uint32_t)o->d2r * 2u, o->ksr);
  o->rate_rel = (uint8_t)syn_eff_rate((uint32_t)o->rr * 4u + 2u, o->ksr);
  o->sus_level = syn_sus_level(o->sl);
  /* phase step: fnum12 = fnum11<<1, (fnum<<block)>>2 + detune, 17-bit clamp, *mult>>1 */
  uint32_t fnum12 = ((uint32_t)(bf & 0x7FFu)) << 1;
  /* PM (vibrato) nudge applied live at render; cache base step here */
  uint32_t blk = (bf >> 11) & 7u;
  uint32_t ps = (fnum12 << blk) >> 2;
  ps = (uint32_t)((int32_t)ps + syn_detune(o->dt, kc));
  ps &= 0x1FFFFu;
  uint32_t mult = (uint32_t)o->mul * 2u;
  if (mult == 0) mult = 1;
  o->step = (ps * mult) >> 1;
}

/* refresh channel freq/algo/pan + all 4 ops */
static inline void syn_refresh_ch(int ch) {
  uint32_t base = (ch < 3) ? 0u : 0x100u;
  uint32_t cc = (ch < 3) ? (uint32_t)ch : (uint32_t)(ch - 3);
  uint8_t lo = SYN.R[base + 0xA0u + cc];
  uint8_t hi = SYN.R[base + 0xA4u + cc];
  uint8_t ba = SYN.R[base + 0xB0u + cc];
  uint8_t lr = SYN.R[base + 0xB4u + cc];
  SYN.ch[ch].fnum  = (uint16_t)(((hi & 7u) << 8) | lo);
  SYN.ch[ch].block = (hi >> 3) & 7u;
  SYN.ch[ch].fb    = (ba >> 3) & 7u;
  SYN.ch[ch].algo  = ba & 7u;
  SYN.ch[ch].pan   = (lr >> 6) & 3u;
  if (SYN.ch[ch].pan == 0) SYN.ch[ch].pan = 3; /* hockey-proven: EA driver writes $B4=00 on sounding channels; LR=0 treated as center (revert if HW capture disagrees) */
  SYN.ch[ch].ams = (lr >> 4) & 3u;
  SYN.ch[ch].pms = lr & 7u;
  for (int s = 0; s < 4; s++) syn_refresh_op(ch, s);
}

/* key on/off for channel mask (slot bits bit4..7 = op1..op4) */
static inline void syn_keyon_ch(int ch, uint8_t mask) {
  for (int s = 0; s < 4; s++) {
    syn_op_t *o = &SYN.op[ch * 4 + s];
    if (mask & (1u << (s + 4u))) {
      /* key ON: restart attack unless already on (legato keeps phase) */
      if (!o->keyon) {
        o->keyon = 1;
        o->state = SYN_EG_ATT;
        o->ssg_hold = 0;
        o->ssg_inv = 0;
        if (o->rate_att >= 62) { o->eg = 0; o->state = SYN_EG_DEC; }
      }
    } else {
      if (o->keyon) {
        o->keyon = 0;
        if (o->state != SYN_EG_OFF) {
          if ((o->ssg & 8u)) { /* SSG-EG: release behaves per pattern */
            o->state = SYN_EG_REL;
          } else {
            o->state = SYN_EG_REL;
          }
        }
      }
    }
  }
}

/* apply one drained YM data write (part/reg decoded at push) */
static inline void syn_apply_ym(uint16_t a, uint8_t v) {
  uint32_t part = (a >> 8) & 1u;
  uint32_t reg = a & 0xFFu;
  SYN.R[(part << 8) | reg] = v;
  SYN.busy_until = SYN.now + 224u;      /* ~32 chip clocks */
  if (reg == 0x22u && part == 0) {
    SYN.lfo_en = (v >> 3) & 1u;
    SYN.lfo_rate = v & 7u;
  } else if (reg == 0x24u && part == 0) {
    /* timer A high */
  } else if (reg == 0x25u && part == 0) {
  } else if (reg == 0x26u && part == 0) {
  } else if (reg == 0x27u && part == 0) {
    uint8_t na_hi = SYN.R[0x24], na_lo = SYN.R[0x25] & 3u;
    uint32_t na = ((uint32_t)na_hi << 2) | na_lo;
    uint32_t nb = SYN.R[0x26];
    SYN.tmA_per = 504u * (1024u - (na & 1023u));
    SYN.tmB_per = 12096u * (256u - (nb & 255u));
    SYN.tmA_load = v & 1u; SYN.tmB_load = (v >> 1) & 1u;
    SYN.tmA_en = (v >> 2) & 1u; SYN.tmB_en = (v >> 3) & 1u;
    if (v & 0x10u) SYN.status &= ~1u;
    if (v & 0x20u) SYN.status &= ~2u;
    if (SYN.tmA_load) SYN.tmA_next = SYN.now + SYN.tmA_per;
    if (SYN.tmB_load) SYN.tmB_next = SYN.now + SYN.tmB_per;
    uint8_t mode = (v >> 6) & 3u;
    uint8_t oldm = SYN.ch3_mode;
    SYN.ch3_mode = mode;
    if (mode != oldm) { for (int s = 0; s < 4; s++) syn_refresh_op(2, s); }
  } else if (reg == 0x28u) {
    uint32_t ch = (v & 3u) + (part ? 3u : 0u);
    if (ch < 6) syn_keyon_ch((int)ch, v);
  } else if (reg == 0x2Au && part == 0) {
    SYN.dac_data = v;
  } else if (reg == 0x2Bu && part == 0) {
    SYN.dac_en = (v >> 7) & 1u;
  } else if (reg >= 0x30u && reg <= 0x9Fu) {
    uint32_t cc = reg & 3u, sl = (reg >> 2) & 3u;
    uint32_t ch = cc + (part ? 3u : 0u);
    if (ch < 6 && sl < 4) syn_refresh_op((int)ch, (int)sl);
  } else if ((reg >= 0xA0u && reg <= 0xA6u) || (reg >= 0xB0u && reg <= 0xB6u)) {
    uint32_t cc = reg & 3u;
    uint32_t ch = cc + (part ? 3u : 0u);
    if (ch < 6) syn_refresh_ch((int)ch);
  } else if (part == 0 && reg >= 0xA8u && reg <= 0xAFu) {
    /* ch3 multi-freq shadow regs (block<<11|fnum layout) */
    uint32_t idx = reg & 3u;
    if (reg < 0xACu) SYN.ch3_bf[idx] = (SYN.ch3_bf[idx] & 0x3800u) | v;
    else SYN.ch3_bf[idx] = (SYN.ch3_bf[idx] & 0xFFu) | ((uint16_t)(v & 0x3Fu) << 8);
    for (int s = 0; s < 4; s++) syn_refresh_op(2, s);
  }
}

/* apply one drained PSG write */
static inline void syn_apply_psg(uint8_t v) {
  if (v & 0x80u) {
    SYN.psg_latch = (v >> 4) & 7u;
    uint8_t reg = SYN.psg_latch;
    if (reg == 6) {
      SYN.psg_noise_mode = v & 7u;
      uint8_t nf = v & 3u;
      if (nf == 3) SYN.psg_per[3] = 0;      /* clocked by tone3 */
      else SYN.psg_per[3] = (uint16_t)(0x10u << (nf + 4)); /* N/512,1024,2048 in PSG clocks */
    } else if ((reg & 1u) == 0) {
      /* tone freq low 4 bits for reg 0,2,4 */
      int t = reg >> 1;
      if (t < 3) SYN.psg_per[t] = (SYN.psg_per[t] & 0x3F0u) | (v & 15u);
    } else {
      int t = reg >> 1;
      if (t < 4) SYN.psg_vol[t] = v & 15u;
    }
  } else {
    uint8_t reg = SYN.psg_latch;
    if (reg == 0 || reg == 2 || reg == 4) {
      int t = reg >> 1;
      if (t < 3) SYN.psg_per[t] = (SYN.psg_per[t] & 15u) | ((uint16_t)(v & 63u) << 4);
    }
  }
  if (SYN.psg_per[0] == 0) SYN.psg_per[0] = 1;
  if (SYN.psg_per[1] == 0) SYN.psg_per[1] = 1;
  if (SYN.psg_per[2] == 0) SYN.psg_per[2] = 1;
}

/* drain events up to target mclk */
static inline void syn_drain(uint64_t target) {
  while (SYN.ev_r < SYN.ev_w) {
    syn_ev_t *e = &SYN.ev[SYN.ev_r & 4095u];
    if (e->mclk > target) break;
    SYN.now = e->mclk;
    if (e->a & 0x200u) syn_apply_psg(e->v);
    else syn_apply_ym(e->a, e->v);
    SYN.ev_r++;
  }
  /* timers */
  if (SYN.tmA_en && SYN.tmA_per && target >= SYN.tmA_next && SYN.tmA_next) {
    SYN.status |= 1u;
    /* CSM: keyon ch2 on timer A expiry */
    if (SYN.ch3_mode == 2) {
      syn_keyon_ch(2, 0xF0u);
      for (int s = 0; s < 4; s++) { SYN.op[2*4+s].keyon = 0; }
    }
    SYN.tmA_next += SYN.tmA_per;
    if (SYN.tmA_next <= target) SYN.tmA_next = target + SYN.tmA_per;
  }
  if (SYN.tmB_en && SYN.tmB_per && target >= SYN.tmB_next && SYN.tmB_next) {
    SYN.status |= 2u;
    SYN.tmB_next += SYN.tmB_per;
    if (SYN.tmB_next <= target) SYN.tmB_next = target + SYN.tmB_per;
  }
  SYN.now = target;
}

/* ---- envelope + phase clocking (per native sample) ---- */

static inline void syn_clock_eg(void) {
  for (int i = 0; i < 24; i++) {
    syn_op_t *o = &SYN.op[i];
    uint8_t ssg_on = (o->ssg & 8u) ? 1u : 0u;
    if (o->state == SYN_EG_OFF) continue;
    if (o->state == SYN_EG_ATT) {
      uint8_t r = o->rate_att;
      if (r >= 62) { o->eg = 0; o->state = SYN_EG_DEC; }
      else {
        /* attack: linear table step (HW curve shape is second-order detail). */
        o->eg -= SYN_EG_STEP[r];
        if (o->eg <= 0) { o->eg = 0; o->state = SYN_EG_DEC; }
      }
    } else if (o->state == SYN_EG_DEC) {
      uint8_t r = o->rate_dec;
      if (r) {
        o->eg += (r >= 62) ? (1 << 20) : SYN_EG_STEP[r];
        if (o->eg >= o->sus_level) { o->eg = o->sus_level; o->state = SYN_EG_SUS; if (o->sus_level >= SYN_EG_FLOOR) o->state = SYN_EG_OFF; }
      }
    } else if (o->state == SYN_EG_SUS) {
      if (ssg_on) {
        /* SSG-EG sustain-phase cycling handled below; plain D2R advance here */
        uint8_t r = o->rate_sus;
        if (r) {
          o->eg += (r >= 62) ? (1 << 20) : SYN_EG_STEP[r];
          if (o->eg > SYN_EG_FLOOR) o->eg = SYN_EG_FLOOR;
        }
        /* SSG pattern state machine */
        uint8_t pat = o->ssg & 7u;
        int hold = (pat & 1u) ? 1 : 0;      /* E bit model: odd patterns hold */
        int alt  = (pat & 2u) ? 1 : 0;
        int inv0 = (pat & 4u) ? 1 : 0;
        if (o->eg >= SYN_EG_FLOOR && !o->ssg_hold) {
          if (hold) { o->ssg_hold = 1; o->eg = inv0 ? SYN_EG_FLOOR : SYN_EG_FLOOR; }
          else {
            o->eg = 0;
            if (alt) o->ssg_inv ^= 1u;
            else o->ssg_inv = inv0 ? 1u : 0u;
          }
        }
      } else {
        uint8_t r = o->rate_sus;
        if (r) {
          o->eg += (r >= 62) ? (1 << 20) : SYN_EG_STEP[r];
          if (o->eg > SYN_EG_FLOOR) { o->eg = SYN_EG_FLOOR; o->state = SYN_EG_OFF; }
        }
      }
    } else if (o->state == SYN_EG_REL) {
      uint8_t r = o->rate_rel;
      if (r == 0) {}
      else if (r >= 62) { o->eg = SYN_EG_FLOOR; o->state = SYN_EG_OFF; }
      else {
        o->eg += SYN_EG_STEP[r];
        if (o->eg >= SYN_EG_FLOOR) { o->eg = SYN_EG_FLOOR; o->state = SYN_EG_OFF; }
      }
    }
  }
}

/* operator sample in modulation units (signed ~ +/-8192) */
static inline int32_t syn_op_out(int ch, int slot, int32_t mod) {
  syn_op_t *o = &SYN.op[ch * 4 + slot];
  if (o->state == SYN_EG_OFF) return 0;
  /* phase with FM modulation: mod carries operator-output units (+-4096 peak);
   * <<6 maps full-scale to +-90deg carrier deviation (DX-like index). */
  int64_t ph = (int64_t)o->phase + ((int64_t)mod << 6);
  uint32_t uph = ((uint32_t)ph) & SYN_PHASE_MASK;
  uint32_t quad = (uph >> 18) & 3u;
  uint32_t mag = (uph >> 8) & 1023u;
  if (quad == 1 || quad == 3) mag = 1023u - mag;  /* mirror odd quadrants */
  /* envelope + TL + AM + sine log-attenuation (shared 256/doubling unit) */
  int32_t env = (int32_t)SYN_LOGSIN[mag] + o->eg + o->tl;
  if (o->am_en && SYN.lfo_am) {
    int32_t amdb = (SYN.lfo_am * (int32_t)SYN.ch[ch].ams) >> 2;
    if (amdb < 0) amdb = 0;
    env += amdb;
  }
  if (env < 0) env = 0;
  if (env > 8192) return 0;                /* below floor */
  uint32_t coarse = (uint32_t)env >> 8;    /* 6dB steps (256 log units) */
  uint32_t fine = (uint32_t)env & 255u;
  uint32_t lin = ((uint32_t)SYN_POW[fine] * 2u) >> (coarse > 14 ? 14 : coarse);
  int32_t s = (int32_t)(lin >> 4);         /* 0..4096 peak */
  if (quad == 2 || quad == 3) s = -s;
  if (o->ssg_inv) s = -s;
  return s;
}

/* LFO advance per native sample (own approximate depths) */
static inline void syn_clock_lfo(void) {
  if (!SYN.lfo_en) { SYN.lfo_pm = 0; SYN.lfo_am = 0; return; }
  SYN.lfo_cnt++;
  /* rate 0..7 -> period 256..32 native samples */
  uint32_t per = 256u >> (SYN.lfo_rate > 3 ? 3 : SYN.lfo_rate);
  if (per < 32) per = 32;
  uint32_t ph = (SYN.lfo_cnt / 1u) % (per * 8u);
  uint32_t tri = ph < per * 4u ? ph : per * 8u - ph;
  SYN.lfo_pm = (int32_t)tri - (int32_t)(per * 2u);   /* signed triangle */
  SYN.lfo_am = (int32_t)tri >> 3;                    /* 0..~ */
}

/* one native YM sample, mono mix in modulation units */
static inline int32_t syn_ym_sample(void) {
  syn_clock_lfo();
  /* advance phases (vibrato PM nudges step; PMS=0 is bit-exact off) */
  for (int i = 0; i < 24; i++) {
    syn_op_t *o = &SYN.op[i];
    if (o->state == SYN_EG_OFF) continue;
    int32_t st = (int32_t)o->step;
    uint32_t pms = SYN.ch[i >> 2].pms;
    if (SYN.lfo_en && pms && SYN.lfo_pm) st += (int32_t)(((int64_t)SYN.lfo_pm * (int64_t)pms * (int64_t)st) >> 16);
    o->phase = (o->phase + (uint32_t)st) & SYN_PHASE_MASK;
  }
  int64_t mix = 0;
  int32_t dac = 0;
  for (int c = 0; c < 6; c++) {
    if (SYN.dac_en && c == 5) {
      dac = ((int32_t)SYN.dac_data - 128) * 64;
      continue;
    }
    if (SYN.ch[c].pan == 0) continue;   /* neither speaker: silent */
    int fb = SYN.ch[c].fb;
    syn_op_t *o1 = &SYN.op[c * 4 + 0];
    int32_t fbmod = 0;
    if (fb) {
      fbmod = (o1->fb_hist[0] + o1->fb_hist[1]) >> (10u - (uint32_t)fb);
    }
    int algo = SYN.ch[c].algo & 7;
    int32_t p1, p2, p3, p4;
    switch (algo) {
      case 0: /* 1->2->3->4 */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, p1);
        p3 = syn_op_out(c, 2, p2);
        p4 = syn_op_out(c, 3, p3);
        mix += p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      case 1: /* (1+2)->3->4 */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, 0);
        p3 = syn_op_out(c, 2, p1 + p2);
        p4 = syn_op_out(c, 3, p3);
        mix += p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      case 2: /* (1+(2->3))->4 */
        p2 = syn_op_out(c, 1, 0);
        p3 = syn_op_out(c, 2, p2);
        p1 = syn_op_out(c, 0, fbmod);
        p4 = syn_op_out(c, 3, p1 + p3);
        mix += p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      case 3: /* ((1->2)+3)->4 */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, p1);
        p3 = syn_op_out(c, 2, 0);
        p4 = syn_op_out(c, 3, p2 + p3);
        mix += p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      case 4: /* (1->2)+(3->4) */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, p1);
        p3 = syn_op_out(c, 2, 0);
        p4 = syn_op_out(c, 3, p3);
        mix += p2 + p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      case 5: /* (1->2)+(1->3)+(1->4): O1 feeds all */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, p1);
        p3 = syn_op_out(c, 2, p1);
        p4 = syn_op_out(c, 3, p1);
        mix += p2 + p3 + p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      case 6: /* (1->2)+3+4 */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, p1);
        p3 = syn_op_out(c, 2, 0);
        p4 = syn_op_out(c, 3, 0);
        mix += p2 + p3 + p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
      default: /* 7: all parallel */
        p1 = syn_op_out(c, 0, fbmod);
        p2 = syn_op_out(c, 1, 0);
        p3 = syn_op_out(c, 2, 0);
        p4 = syn_op_out(c, 3, 0);
        mix += p1 + p2 + p3 + p4;
        o1->fb_hist[1] = o1->fb_hist[0]; o1->fb_hist[0] = p1;
        break;
    }
  }
  /* HW sums channels (no averaging): sparse mixes are quiet, tutti is loud.
   * Single full-scale carrier ~= +-4096 -> +-2949 in int16 after render gain. */
  return (int32_t)(mix + dac);
}

/* ---- PSG advance/sample (PSG clocks = mclk/240) ---- */

static const uint16_t SYN_PSG_LIN[15] __attribute__((unused)) =
  { 8192,6507,5168,4105,3260,2590,2057,1634,1298,1031,819,650,516,410,326 };

/* advance PSG counters from SYN.psg_last to target mclk (deterministic) */
static inline void syn_psg_to(uint64_t target) {
  if (target <= SYN.psg_last) return;
  uint64_t d = target - SYN.psg_last;
  SYN.psg_last = target;
  uint32_t total = d + SYN.psg_frac;
  uint32_t steps = total / 240u;
  SYN.psg_frac = total % 240u;
  for (uint32_t i = 0; i < steps; i++) {
    for (int t = 0; t < 3; t++) {
      if (SYN.psg_per[t] == 0) continue;
      if (--SYN.psg_cnt[t] == 0) { SYN.psg_cnt[t] = SYN.psg_per[t]; SYN.psg_po[t] ^= 1; }
    }
    uint16_t per3 = SYN.psg_per[3];
    if ((SYN.psg_noise_mode & 3u) == 3) per3 = SYN.psg_per[2];
    if (per3 == 0) per3 = 1;
    if (--SYN.psg_cnt[3] == 0) {
      SYN.psg_cnt[3] = per3;
      uint8_t white = (SYN.psg_noise_mode >> 2) & 1u;
      uint16_t nb;
      if (white) nb = ((SYN.psg_lfsr & 1u) ^ ((SYN.psg_lfsr >> 3) & 1u)) & 1u;
      else nb = SYN.psg_lfsr & 1u;
      SYN.psg_lfsr = (SYN.psg_lfsr >> 1) | (nb << 15);
    }
  }
}

/* current PSG output in linear units (~ +/-32768 for 4 full-scale voices) */
static inline int32_t syn_psg_sample(void) {
  int32_t out = 0;
  for (int t = 0; t < 3; t++) {
    uint8_t v = SYN.psg_vol[t] & 15u;
    if (v >= 15) continue;
    int hi = SYN.psg_po[t] ? 1 : -1;
    out += hi * (int32_t)SYN_PSG_LIN[v];
  }
  {
    uint8_t v = SYN.psg_vol[3] & 15u;
    if (v < 15) {
      int n = (SYN.psg_lfsr & 1u) ? 1 : -1;
      out += n * (int32_t)SYN_PSG_LIN[v];
    }
  }
  return out;
}

/* ---- frame render: mclk span -> 735 mono int16 ----
 * Drains events in mclk order, renders native YM samples every 1008 mclk
 * (EG every 4th), advances + samples PSG at the same instants, then
 * linear-resamples the native span to exactly 735 output samples.
 * Deterministic: same writes + same span = bit-identical output. */

static inline void syn_render_frame(uint64_t mclk_start, uint64_t mclk_end, int16_t *out) {
  if (mclk_end <= mclk_start) {
    for (int i = 0; i < SYN_FRAME_OUT; i++) out[i] = 0;
    return;
  }
  if (SYN.psg_last < mclk_start || SYN.psg_last > mclk_end) { SYN.psg_last = mclk_start; SYN.psg_frac = 0; }
  uint64_t span = mclk_end - mclk_start;
  uint32_t n = span / SYN_NATIVE_MCLK;
  if (n < 1) n = 1;
  if (n > SYN_MAX_NATIVE) n = SYN_MAX_NATIVE;
  for (uint32_t k = 0; k < n; k++) {
    uint64_t target = mclk_start + span * (k + 1) / n;
    syn_drain(target);
    syn_psg_to(target);
    if ((SYN.eg_tick++ & 3u) == 0) syn_clock_eg();
    int32_t ym = syn_ym_sample();
    int32_t psg = syn_psg_sample();
    /* mix: YM modulation units (~ +/-4096 peak per op-pair) + PSG linear.
     * Scale to a common domain: YM * 4 ~= PSG voice scale. */
    float m = (float)ym * 4.0f * SYN_YM_MASTER + (float)psg * SYN_PSG_MASTER;
    if (m > 32767.0f) m = 32767.0f;
    if (m < -32768.0f) m = -32768.0f;
    SYN.work[k] = (int32_t)m;
  }
  /* linear resample n natives -> 735 */
  for (int i = 0; i < SYN_FRAME_OUT; i++) {
    float pos = n > 1 ? (float)i * (float)(n - 1) / (float)(SYN_FRAME_OUT - 1) : 0.0f;
    uint32_t k0 = (uint32_t)pos;
    uint32_t k1 = k0 + 1 < n ? k0 + 1 : k0;
    float fr = pos - (float)k0;
    float v = (float)SYN.work[k0] * (1.0f - fr) + (float)SYN.work[k1] * fr;
    if (v > 32767.0f) v = 32767.0f;
    if (v < -32768.0f) v = -32768.0f;
    out[i] = (int16_t)v;
  }
}

#endif /* SYNTH_H */
