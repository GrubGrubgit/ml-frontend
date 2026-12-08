#ifndef ML_GX_STDLIB_H
#define ML_GX_STDLIB_H
#ifndef NULL
#define NULL ((void*)0)
#endif
typedef __SIZE_TYPE__ size_t;
void abort(void); void exit(int c);
void free(void *p); void *malloc(size_t n); void *calloc(size_t a, size_t b); void *realloc(void *p, size_t n);
int abs(int x); long labs(long x);
int atoi(const char *s); long atol(const char *s);
void qsort(void *b, size_t n, size_t s, int (*cmp)(const void *, const void *));
int rand(void); void srand(unsigned x);
char *getenv(const char *n);

#ifndef RAND_MAX
#define RAND_MAX 32767
#endif
#define alloca __builtin_alloca
#endif
