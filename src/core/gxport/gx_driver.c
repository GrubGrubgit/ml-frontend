#include "shared.h"
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <setjmp.h>
#include "ntsc/md_ntsc.h"
#include "ntsc/sms_ntsc.h"
t_config config;
md_ntsc_t *md_ntsc = 0;
sms_ntsc_t *sms_ntsc = 0;
static uint8 gx_bitmap_back[720u*576u*4u];
static int16 gx_soundbuf[3068];
static const unsigned char *gx_rom_src = 0;
static int gx_rom_len = 0;
int load_archive(char *filename, unsigned char *buffer, int maxsize, char *extension){
  int n; int i;
  (void)filename;
  if(!gx_rom_src || gx_rom_len<=0) return 0;
  n = gx_rom_len < maxsize ? gx_rom_len : maxsize;
  for(i=0;i<n;i++) buffer[i]=gx_rom_src[i];
  extension[0]=77; extension[1]=68; extension[2]=0; extension[3]=0;
  return n;
}
void set_config_defaults(void){
  int i;
  config.hq_fm=1; config.filter=1; config.hq_psg=1;
  config.ym2612=0; config.ym2413=2; config.ym3438=0; config.opll=0;
  config.cd_latency=0;
  config.psg_preamp=150; config.fm_preamp=100;
  config.cdda_volume=100; config.pcm_volume=100;
  config.lp_range=39321;
  config.low_freq=880; config.high_freq=5000;
  config.lg=100; config.mg=100; config.hg=100;
  config.mono=0;
  config.system=0; config.region_detect=0;
  config.vdp_mode=0; config.master_clock=0;
  config.force_dtack=0; config.addr_error=0;
  config.bios=0; config.lock_on=0; config.add_on=0; config.hot_swap=0;
  config.invert_mouse=0;
  config.gun_cursor[0]=0; config.gun_cursor[1]=0;
  config.overscan=0; config.gg_extra=0;
  config.ntsc=0; config.lcd=0; config.render=0;
  config.enhanced_vscroll=0; config.enhanced_vscroll_limit=8;
  config.no_sprite_limit=0;
  input.system[0]=1; input.system[1]=1;
  for(i=0;i<8;i++){ config.input[i].padtype=3; input.dev[i]=1; input.pad[i]=0; }
  input.dev[0]=1; input.dev[1]=1;
}
int gx_boot(const unsigned char *rom, int len){
  int ok;
  if(!rom || len<=0) return -1;
  memset(&bitmap,0,sizeof(bitmap));
  bitmap.width=720; bitmap.height=576; bitmap.pitch=720*4;
  bitmap.data=gx_bitmap_back;
  if(!md_ntsc) md_ntsc=(md_ntsc_t*)calloc(1,sizeof(md_ntsc_t));
  if(!sms_ntsc) sms_ntsc=(sms_ntsc_t*)calloc(1,sizeof(sms_ntsc_t));
  if(!md_ntsc || !sms_ntsc) return -2;
  set_config_defaults();
  input.system[0]=1; input.system[1]=1;
  gx_rom_src=rom; gx_rom_len=len;
  ok = load_rom("rom.md");
  gx_rom_src=0; gx_rom_len=0;
  if(ok<=0) return -3;
  if(system_hw!=0x80 && system_hw!=0x81) return -4;
  audio_init(44100,0);
  system_init();
  system_reset();
  return 0;
}
void gx_set_pad(int port, unsigned pad){
  if(port<0||port>7) return;
  input.pad[port]=(uint16)(pad&0xFFFu);
}
void gx_frame(void){ system_frame_gen(0); }
unsigned char *gx_video(void){ return bitmap.data + bitmap.viewport.y*bitmap.pitch + bitmap.viewport.x*4; }
int gx_video_w(void){ return bitmap.viewport.w; }
int gx_video_h(void){ return bitmap.viewport.h; }
int gx_video_pitch(void){ return bitmap.pitch; }
int16 *gx_audio_buf(void){ return gx_soundbuf; }
int gx_audio_update(void){ return audio_update(gx_soundbuf); }
int gx_system_hw(void){ return system_hw; }
int gx_region(void){ return region_code; }
