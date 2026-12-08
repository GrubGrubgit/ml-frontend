#ifndef ML_GX_STRING_H
#define ML_GX_STRING_H
typedef __SIZE_TYPE__ size_t;
void *memset(void *d, int c, size_t n);
void *memcpy(void *d, const void *s, size_t n);
void *memmove(void *d, const void *s, size_t n);
int memcmp(const void *a, const void *b, size_t n);
size_t strlen(const char *s);
char *strcpy(char *d, const char *s); char *strncpy(char *d, const char *s, size_t n);
char *strcat(char *d, const char *s);
int strcmp(const char *a, const char *b); int strncmp(const char *a, const char *b, size_t n);
char *strchr(const char *s, int c); char *strrchr(const char *s, int c);
char *strstr(const char *h, const char *n);
char *strtok_r(char *s, const char *d, char **sv);
char *strdup(const char *s);
void *memchr(const void *s, int c, size_t n);
#endif
