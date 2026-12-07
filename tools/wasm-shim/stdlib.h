#ifndef SPIKE_STDLIB_H
#define SPIKE_STDLIB_H
#ifndef NULL
#define NULL ((void*)0)
#endif
void abort(void);
void free(void *p);
void *malloc(__SIZE_TYPE__ n);
void *calloc(__SIZE_TYPE__ a, __SIZE_TYPE__ b);
#endif
