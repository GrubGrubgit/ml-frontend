#ifndef ML_GX_STDIO_H
#define ML_GX_STDIO_H
typedef __SIZE_TYPE__ size_t;
typedef struct { char _x; } FILE;
extern FILE *stderr;
#define SEEK_SET 0
#define SEEK_CUR 1
#define SEEK_END 2
int fprintf(FILE *s, const char *f, ...);
int fputc(int c, FILE *s);
int fputs(const char *s, FILE *f);
int printf(const char *f, ...);
int sprintf(char *d, const char *f, ...);
int snprintf(char *d, size_t n, const char *f, ...);
FILE *fopen(const char *path, const char *mode);
int fclose(FILE *f);
size_t fread(void *p, size_t s, size_t n, FILE *f);
size_t fwrite(const void *p, size_t s, size_t n, FILE *f);
int fseek(FILE *f, long off, int whence);
long ftell(FILE *f);
char *fgets(char *d, int n, FILE *f);
#endif
