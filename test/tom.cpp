// Toca um tom continuo, para os testes de som: tom.exe <frequencia>
#include <windows.h>
#include <mmsystem.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
int main(int, char **v) {
  const int n = 48000, b = n * 4; char *w = (char *)malloc(44 + b); int x; short y;
  memcpy(w, "RIFF", 4); x = 36 + b; memcpy(w + 4, &x, 4); memcpy(w + 8, "WAVEfmt ", 8); x = 16; memcpy(w + 16, &x, 4);
  y = 1; memcpy(w + 20, &y, 2); y = 2; memcpy(w + 22, &y, 2); x = 48000; memcpy(w + 24, &x, 4); x = 192000; memcpy(w + 28, &x, 4);
  y = 4; memcpy(w + 32, &y, 2); y = 16; memcpy(w + 34, &y, 2); memcpy(w + 36, "data", 4); x = b; memcpy(w + 40, &x, 4);
  for (int i = 0; i < n; i++) { y = (short)(6000 * sin(2 * 3.14159265358979 * atoi(v[1]) * i / 48000)); memcpy(w + 44 + i * 4, &y, 2); memcpy(w + 46 + i * 4, &y, 2); }
  PlaySoundA(w, NULL, SND_MEMORY | SND_LOOP | SND_ASYNC); Sleep(120000);
}
