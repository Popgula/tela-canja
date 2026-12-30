// Captura SOMENTE o som do programa dono de uma janela ou, na tela inteira, o som do computador.
// Uso: janela-audio.exe <HWND decimal>   -> PCM 16 bits, 48000 Hz, estereo, na saida padrao.
// Ou:  janela-audio.exe --exceto <PID>    -> som do computador, menos o do proprio Tela Canja (evita eco).
// Requer Windows 10 2004 (build 19041) ou mais novo.
#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <initguid.h>
#include <objbase.h>
#include <objidl.h>
#include <propidl.h>
#include <mmreg.h>
#include <audioclient.h>
#include <mmdeviceapi.h>
#include <io.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <atomic>

// Definicoes de audioclientactivationparams.h, com nomes proprios para nao depender do SDK
struct LoopbackParams { DWORD targetPid; int mode; };          // mode 0 = incluir a arvore do processo
struct ActivationParams { int type; LoopbackParams loopback; }; // type 1 = process loopback
static const wchar_t *kDevice = L"VAD\\Process_Loopback";

static const IID kIID_IAudioClient = {0x1CB9AD4C,0xDBFA,0x4c32,{0xB1,0x78,0xC2,0xF5,0x68,0xA7,0x03,0xB2}};
static const IID kIID_IAudioCaptureClient = {0xC8ADBD64,0xE71E,0x48a0,{0xA4,0xDE,0x18,0x5C,0x39,0x5C,0xD3,0x17}};
static const IID kIID_Handler = {0x41D949AB,0x9862,0x444A,{0x80,0xF6,0xC2,0x61,0x33,0x4D,0xA5,0xEB}};
static const IID kIID_Agile = {0x94ea2b94,0xe9cc,0x49e0,{0xc0,0xff,0xee,0x64,0xca,0x8f,0x5b,0x90}};

class Handler : public IActivateAudioInterfaceCompletionHandler {
  std::atomic<ULONG> refs{1};
public:
  HANDLE done = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  HRESULT hr = E_FAIL;
  IAudioClient *client = nullptr;
  STDMETHODIMP QueryInterface(REFIID iid, void **out) override {
    if (IsEqualIID(iid, IID_IUnknown) || IsEqualIID(iid, kIID_Handler) || IsEqualIID(iid, kIID_Agile)) {
      *out = static_cast<IActivateAudioInterfaceCompletionHandler *>(this); AddRef(); return S_OK;
    }
    *out = nullptr; return E_NOINTERFACE;
  }
  STDMETHODIMP_(ULONG) AddRef() override { return ++refs; }
  STDMETHODIMP_(ULONG) Release() override { return --refs; } // vive ate o fim do programa
  STDMETHODIMP ActivateCompleted(IActivateAudioInterfaceAsyncOperation *op) override {
    HRESULT res = E_FAIL; IUnknown *unk = nullptr;
    hr = op->GetActivateResult(&res, &unk);
    if (SUCCEEDED(hr)) hr = res;
    if (SUCCEEDED(hr) && unk) hr = unk->QueryInterface(kIID_IAudioClient, (void **)&client);
    if (unk) unk->Release();
    SetEvent(done);
    return S_OK;
  }
};

static int fail(const char *step, HRESULT hr) { fprintf(stderr, "ERRO %s 0x%08lx\n", step, (unsigned long)hr); return 2; }

// O aplicativo fecha a entrada padrao para mandar parar
static DWORD WINAPI watchStdin(void *) {
  char b[16]; DWORD n;
  while (ReadFile(GetStdHandle(STD_INPUT_HANDLE), b, sizeof b, &n, nullptr) && n) {}
  ExitProcess(0);
}

int main(int argc, char **argv) {
  if (argc < 2) return fail("argumento", E_INVALIDARG);
  DWORD pid = 0;
  int modo = 0;
  if (argc > 2 && !strcmp(argv[1], "--exceto")) { pid = strtoul(argv[2], nullptr, 10); modo = 1; }
  else GetWindowThreadProcessId((HWND)(uintptr_t)strtoull(argv[1], nullptr, 10), &pid);
  if (!pid) return fail("janela", E_INVALIDARG);

  HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  if (FAILED(hr)) return fail("com", hr);
  typedef HRESULT(WINAPI *ActivateFn)(LPCWSTR, REFIID, PROPVARIANT *, IActivateAudioInterfaceCompletionHandler *, IActivateAudioInterfaceAsyncOperation **);
  HMODULE dll = LoadLibraryW(L"Mmdevapi.dll");
  ActivateFn activate = dll ? (ActivateFn)(void *)GetProcAddress(dll, "ActivateAudioInterfaceAsync") : nullptr;
  if (!activate) return fail("mmdevapi", E_NOTIMPL);

  ActivationParams params = {1, {pid, modo}};
  PROPVARIANT pv; ZeroMemory(&pv, sizeof pv);
  pv.vt = VT_BLOB; pv.blob.cbSize = sizeof params; pv.blob.pBlobData = (BYTE *)&params;
  static Handler handler;
  IActivateAudioInterfaceAsyncOperation *op = nullptr;
  hr = activate(kDevice, kIID_IAudioClient, &pv, &handler, &op);
  if (FAILED(hr)) return fail("ativar", hr);
  if (WaitForSingleObject(handler.done, 8000) != WAIT_OBJECT_0) return fail("espera", E_FAIL);
  if (FAILED(handler.hr) || !handler.client) return fail("cliente", handler.hr);

  WAVEFORMATEX f = {};
  f.wFormatTag = WAVE_FORMAT_PCM; f.nChannels = 2; f.nSamplesPerSec = 48000; f.wBitsPerSample = 16;
  f.nBlockAlign = 4; f.nAvgBytesPerSec = 48000 * 4;
  hr = handler.client->Initialize(AUDCLNT_SHAREMODE_SHARED,
      AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | 0x80000000 /*AUTOCONVERTPCM*/, 200000, 0, &f, nullptr);
  if (FAILED(hr)) return fail("formato", hr);
  HANDLE ready = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  hr = handler.client->SetEventHandle(ready);
  if (FAILED(hr)) return fail("evento", hr);
  IAudioCaptureClient *cap = nullptr;
  hr = handler.client->GetService(kIID_IAudioCaptureClient, (void **)&cap);
  if (FAILED(hr)) return fail("captura", hr);

  _setmode(_fileno(stdout), _O_BINARY);
  HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
  CreateThread(nullptr, 0, watchStdin, nullptr, 0, nullptr);
  hr = handler.client->Start();
  if (FAILED(hr)) return fail("iniciar", hr);
  fprintf(stderr, "OK\n"); fflush(stderr);

  static BYTE zeros[4 * 48000];
  for (;;) {
    WaitForSingleObject(ready, 500);
    UINT32 frames = 0;
    while (SUCCEEDED(hr = cap->GetNextPacketSize(&frames)) && frames) {
      BYTE *data; DWORD flags;
      hr = cap->GetBuffer(&data, &frames, &flags, nullptr, nullptr);
      if (FAILED(hr)) return fail("buffer", hr);
      DWORD bytes = frames * 4, written = 0;
      if (bytes > sizeof zeros) bytes = sizeof zeros;
      BOOL ok = WriteFile(out, (flags & AUDCLNT_BUFFERFLAGS_SILENT) ? zeros : data, bytes, &written, nullptr);
      cap->ReleaseBuffer(frames);
      if (!ok) return 0;
    }
    if (FAILED(hr)) return fail("pacote", hr);
  }
}
