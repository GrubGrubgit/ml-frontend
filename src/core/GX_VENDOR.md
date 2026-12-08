# GX core vendoring (Genesis Plus GX)

- Origin: https://github.com/ekeeke/Genesis-Plus-GX (master, fetched 2026-12-08).
- License: non-commercial, source-must-ship (see gx-upstream/LICENSE.txt).
  Compliance: the complete vendored subset below IS the shipped source for
  every component used by build/gx.wasm; our modifications live in
  ../gxport/ (port shims) and are documented here.
- Vendored subset (gx-upstream/): all of upstream core/ EXCEPT Sega-CD block
  (core/cd_hw/*.c and core/cd_hw/libchdr/ excluded: CHD/zlib bulk, unneeded
  for cartridge Mutant League Hockey). Kept: all 64 compiled .c, all 90 .h
  (minus libchdr), LICENSE.txt. Upstream files UNMODIFIED (byte-identical).
- Our port layer (gxport/, original work): osd.h (sprite macros from
  libretro/osd.h + BIOS path defines from sdl/osd.h + port decls +
  cdStream/FILE map), config.h (sdl/config.h + no_sprite_limit),
  freestanding libc shims (stdio/stdlib/string/alloca/assert/ctype/errno/
  inttypes/math/sys/types), gx_support.c (arena malloc, libc, sprintf,
  qsort, crc32, setjmp->0/longjmp->trap, Sega-CD traps except cdd_load->0),
  gx_driver.c (t_config owner, NTSL allocs, bitmap/audio buffers,
  memory-ROM load_archive, gx_boot/gx_set_pad/gx_frame/video/audio API).
- Known bounds: longjmp trap (address-error path; game never fires it -
  proven by silent title/boot runs); cdd_load returns 0 (CD images
  unsupported in this spike); math (sin/cos/log/pow/floor/exp) satisfied
  as wasm host imports from JS Math at instantiation.
