#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <setjmp.h>
#define ARENA_SIZE (8u*1024u*1024u)
static unsigned char gx_arena[ARENA_SIZE];
static unsigned gx_arena_pos = 0;
void *malloc(size_t n){
  unsigned need = (((unsigned)n)+7u)/8u*8u+8u;
  unsigned char *p;
  if(gx_arena_pos+need > ARENA_SIZE) return 0;
  p = gx_arena+gx_arena_pos;
  p[0]=(unsigned char)((unsigned)n&255u); p[1]=(unsigned char)(((unsigned)n>>8)&255u);
  p[2]=(unsigned char)(((unsigned)n>>16)&255u); p[3]=(unsigned char)(((unsigned)n>>24)&255u);
  p[4]=0; p[5]=0; p[6]=0; p[7]=0;
  gx_arena_pos += need;
  return (void*)(p+8);
}
void free(void *p){ (void)p; }
void *calloc(size_t a, size_t b){
  size_t n = a*b; void *p = malloc(n);
  if(p){ unsigned i; unsigned char *q=(unsigned char*)p; for(i=0;i<(unsigned)n;i++) q[i]=0; }
  return p;
}
void *realloc(void *p, size_t n){
  unsigned char *h; unsigned old; void *q;
  unsigned i; unsigned char *s,*d;
  if(!p) return malloc(n);
  h = (unsigned char*)p-8;
  old = (unsigned)h[0]|((unsigned)h[1]<<8)|((unsigned)h[2]<<16)|((unsigned)h[3]<<24);
  if((unsigned)n <= old) return p;
  q = malloc(n);
  if(q){ s=(unsigned char*)p; d=(unsigned char*)q; for(i=0;i<old;i++) d[i]=s[i]; }
  return q;
}
void *memset(void *d, int c, size_t n){
  unsigned i; unsigned char *p=(unsigned char*)d;
  for(i=0;i<(unsigned)n;i++) p[i]=(unsigned char)c;
  return d;
}
void *memcpy(void *d, const void *s, size_t n){
  unsigned i; unsigned char *p=(unsigned char*)d; const unsigned char *q=(const unsigned char*)s;
  for(i=0;i<(unsigned)n;i++) p[i]=q[i];
  return d;
}
void *memmove(void *d, const void *s, size_t n){
  unsigned i; unsigned char *p=(unsigned char*)d; const unsigned char *q=(const unsigned char*)s;
  if(p<q){ for(i=0;i<(unsigned)n;i++) p[i]=q[i]; }
  else if(p>q){ i=(unsigned)n; while(i>0){ i--; p[i]=q[i]; } }
  return d;
}
int memcmp(const void *a, const void *b, size_t n){
  unsigned i; const unsigned char *p=(const unsigned char*)a;
  const unsigned char *q=(const unsigned char*)b;
  for(i=0;i<(unsigned)n;i++){ if(p[i]!=q[i]) return (int)p[i]-(int)q[i]; }
  return 0;
}
void *memchr(const void *s, int c, size_t n){
  unsigned i; const unsigned char *p=(const unsigned char*)s;
  for(i=0;i<(unsigned)n;i++){ if(p[i]==(unsigned char)c) return (void*)(p+i); }
  return 0;
}
size_t strlen(const char *s){ size_t n=0; while(s[n]) n++; return n; }
char *strcpy(char *d, const char *s){ char *r=d; while((*d++=*s++)){} return r; }
char *strncpy(char *d, const char *s, size_t n){
  unsigned i; for(i=0;i<(unsigned)n;i++){ d[i]=s[i]; if(!s[i]){ i++; for(;i<(unsigned)n;i++) d[i]=0; break; } }
  return d;
}
char *strcat(char *d, const char *s){ strcpy(d+strlen(d), s); return d; }
int strcmp(const char *a, const char *b){
  while(*a && *a==*b){ a++; b++; } return (int)(unsigned char)*a-(int)(unsigned char)*b;
}
int strncmp(const char *a, const char *b, size_t n){
  unsigned i; for(i=0;i<(unsigned)n;i++){ if(a[i]!=b[i]||!a[i]) return (int)(unsigned char)a[i]-(int)(unsigned char)b[i]; }
  return 0;
}
char *strstr(const char *h, const char *n_){
  unsigned hn = (unsigned)strlen(h), nn = (unsigned)strlen(n_);
  unsigned i;
  if(!nn) return (char*)h;
  for(i=0;i+nn<=hn;i++){ if(!memcmp(h+i,n_,nn)) return (char*)(h+i); }
  return 0;
}
int toupper(int c){ if(c>=97&&c<=122) return c-32; return c; }
int abs(int x){ return x<0?-x:x; }
long labs(long x){ return x<0?-x:x; }
static unsigned gx_rand_state = 1;
int rand(void){ gx_rand_state = gx_rand_state*1103515245u+12345u; return (int)((gx_rand_state>>16)&32767u); }
void srand(unsigned x){ gx_rand_state = x?x:1u; }
int errno = 0;
static FILE gx_stderr_obj; FILE *stderr = &gx_stderr_obj;
void qsort(void *b, size_t n, size_t s, int (*cmp)(const void*,const void*)){
  unsigned i,j; unsigned char *a=(unsigned char*)b;
  unsigned char tmp[256];
  for(i=1;i<(unsigned)n;i++){
    for(j=i;j>0;j--){
      void *p=a+(j-1)*s, *q=a+j*s;
      unsigned k;
      if(cmp(p,q)<=0) break;
      if(s>sizeof(tmp)) return;
      for(k=0;k<(unsigned)s;k++) tmp[k]=((unsigned char*)p)[k];
      for(k=0;k<(unsigned)s;k++) ((unsigned char*)p)[k]=((unsigned char*)q)[k];
      for(k=0;k<(unsigned)s;k++) ((unsigned char*)q)[k]=tmp[k];
    }
  }
}
static char *gx_emit_uint(char *o, unsigned v, int base, int upper, int width, int zeropad){
  char buf[32]; int n=0; int i;
  const char *dig = upper?"0123456789ABCDEF":"0123456789abcdef";
  if(!v) buf[n++]=48;
  while(v){ buf[n++]=dig[v%(unsigned)base]; v/=(unsigned)base; }
  while(n<width){ buf[n++]=zeropad?48:32; }
  for(i=n-1;i>=0;i--){ *o++=buf[i]; }
  return o;
}
static int gx_vsprintf(char *d, const char *f, __builtin_va_list ap){
  char *o=d;
  while(*f){
    if(*f!=37){ *o++=*f++; continue; }
    f++;
    {
      int zeropad=0; int width=0;
      if(*f==48){ zeropad=1; f++; }
      while(*f>=48&&*f<=57){ width=width*10+(*f-48); f++; }
      if(*f==100||*f==105){ int v=__builtin_va_arg(ap,int); if(v<0){ *o++=45; v=-v; } o=gx_emit_uint(o,(unsigned)v,10,0,width,zeropad); f++; }
      else if(*f==117){ unsigned v=__builtin_va_arg(ap,unsigned); o=gx_emit_uint(o,v,10,0,width,zeropad); f++; }
      else if(*f==120||*f==88||*f==112){ unsigned v=__builtin_va_arg(ap,unsigned); o=gx_emit_uint(o,v,16,*f==88,width,zeropad); f++; }
      else if(*f==115){ const char *s=__builtin_va_arg(ap,const char*); if(!s)s="(null)"; while(*s)*o++=*s++; f++; }
      else if(*f==99){ *o++=(char)__builtin_va_arg(ap,int); f++; }
      else if(*f==37){ *o++=37; f++; }
      else { *o++=37; }
    }
  }
  *o=0;
  return (int)(o-d);
}
int sprintf(char *d, const char *f, ...){
  int r; __builtin_va_list ap; __builtin_va_start(ap,f);
  r = gx_vsprintf(d,f,ap); __builtin_va_end(ap); return r;
}
int snprintf(char *d, size_t n, const char *f, ...){
  int r; char tmp[1024]; __builtin_va_list ap; __builtin_va_start(ap,f);
  r = gx_vsprintf(tmp,f,ap); __builtin_va_end(ap);
  { unsigned i; for(i=0;i+1<(unsigned)n&&tmp[i];i++) d[i]=tmp[i]; if(n) d[i]=0; }
  return r;
}
int printf(const char *f, ...){ (void)f; return 0; }
int fprintf(FILE *s, const char *f, ...){ (void)s; (void)f; return 0; }
int fputc(int c, FILE *s){ (void)c; (void)s; return c; }
int fputs(const char *s, FILE *f){ (void)s; (void)f; return 0; }
FILE *fopen(const char *path, const char *mode){ (void)path; (void)mode; return 0; }
int fclose(FILE *f){ (void)f; return 0; }
size_t fread(void *p, size_t s, size_t n, FILE *f){ (void)p; (void)s; (void)n; (void)f; return 0; }
size_t fwrite(const void *p, size_t s, size_t n, FILE *f){ (void)p; (void)s; (void)n; (void)f; return 0; }
int fseek(FILE *f, long off, int whence){ (void)f; (void)off; (void)whence; return -1; }
long ftell(FILE *f){ (void)f; return -1L; }
char *fgets(char *d, int n, FILE *f){ (void)d; (void)n; (void)f; return 0; }
void osd_input_update(void){}
void ROMCheatUpdate(void){}
unsigned long crc32(unsigned long crc, const unsigned char *buf, unsigned int len){
  unsigned i,j; unsigned c = (unsigned)crc ^ 0xFFFFFFFFu;
  for(i=0;i<len;i++){ c ^= buf[i]; for(j=0;j<8;j++){ c = (c&1u)?(0xEDB88320u^(c>>1)):(c>>1); } }
  return (unsigned long)(c ^ 0xFFFFFFFFu);
}
int setjmp(jmp_buf env){ (void)env; return 0; }
void longjmp(jmp_buf env, int v){ (void)env; (void)v; __builtin_trap(); }
#include "shared.h"
#include "cd_hw/scd.h"
#include "cd_hw/cdc.h"
#include "cd_hw/cdd.h"
#include "cd_hw/pcm.h"
void scd_init(void){ __builtin_trap(); }
void scd_reset(int hard){ (void)hard; __builtin_trap(); }
void scd_update(unsigned int cycles){ (void)cycles; __builtin_trap(); }
void scd_end_frame(unsigned int cycles){ (void)cycles; __builtin_trap(); }
int scd_context_load(uint8 *state, char *version){ (void)state; (void)version; __builtin_trap(); return -1; }
int scd_context_save(uint8 *state){ (void)state; __builtin_trap(); return -1; }
int scd_68k_irq_ack(int level){ (void)level; __builtin_trap(); return 0; }
void prg_ram_dma_w(unsigned int length){ (void)length; __builtin_trap(); }
void word_ram_2M_dma_w(unsigned int length){ (void)length; __builtin_trap(); }
void cdc_init(void){ __builtin_trap(); }
void cdc_reset(void){ __builtin_trap(); }
int cdc_context_save(uint8 *state){ (void)state; __builtin_trap(); return -1; }
int cdc_context_load(uint8 *state){ (void)state; __builtin_trap(); return -1; }
void cdc_dma_init(void){ __builtin_trap(); }
void cdc_dma_update(unsigned int cycles){ (void)cycles; __builtin_trap(); }
void cdc_decoder_update(uint32 header){ (void)header; __builtin_trap(); }
void cdc_reg_w(unsigned char data){ (void)data; __builtin_trap(); }
unsigned short cdc_host_r(uint8 cpu_access){ (void)cpu_access; __builtin_trap(); return 0; }
void cdd_init(int samplerate){ (void)samplerate; __builtin_trap(); }
void cdd_reset(void){ __builtin_trap(); }
int cdd_context_save(uint8 *state){ (void)state; __builtin_trap(); return -1; }
int cdd_context_load(uint8 *state, char *version){ (void)state; (void)version; __builtin_trap(); return -1; }
int cdd_load(char *filename, char *header){ (void)filename; (void)header; return 0; }
void cdd_unload(void){ __builtin_trap(); }
void cdd_read_data(uint8 *dst, uint8 *subheader){ (void)dst; (void)subheader; __builtin_trap(); }
void cdd_seek_audio(int index, int lba){ (void)index; (void)lba; __builtin_trap(); }
void cdd_read_audio(unsigned int samples){ (void)samples; __builtin_trap(); }
void cdd_update_audio(unsigned int samples){ (void)samples; __builtin_trap(); }
void pcm_init(double clock, int rate){ (void)clock; (void)rate; __builtin_trap(); }
void pcm_reset(void){ __builtin_trap(); }
int pcm_context_save(uint8 *state){ (void)state; __builtin_trap(); return -1; }
int pcm_context_load(uint8 *state){ (void)state; __builtin_trap(); return -1; }
void pcm_update(unsigned int samples){ (void)samples; __builtin_trap(); }
void pcm_write(unsigned int address, unsigned char data, unsigned int cycles){
  (void)address; (void)data; (void)cycles; __builtin_trap();
}
unsigned char pcm_read(unsigned int address, unsigned int cycles){
  (void)address; (void)cycles; __builtin_trap(); return 0;
}
void pcm_ram_dma_w(unsigned int length){ (void)length; __builtin_trap(); }
