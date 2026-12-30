// Captura SOMENTE o som do programa dono de uma janela ou, na tela inteira, o som do computador.
// Uso: janela-audio.exe <HWND decimal>   -> PCM 16 bits, 48000 Hz, estereo, na saida padrao.
// Ou:  janela-audio.exe --tudo-menos <PID> [nome...]
//      som de todos os programas, menos o do PID (o Tela Canja) e os de executavel com esses nomes (ex.: discord).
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
#include <map>
#include <set>
#include <string>
#include <vector>
#include <audiopolicy.h>
#include <tlhelp32.h>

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

typedef HRESULT(WINAPI *ActivateFn)(LPCWSTR, REFIID, PROPVARIANT *, IActivateAudioInterfaceCompletionHandler *, IActivateAudioInterfaceAsyncOperation **);
static ActivateFn activate;

struct Captura { IAudioClient *client = nullptr; IAudioCaptureClient *cap = nullptr; HANDLE ready = nullptr; };

// Abre a captura do som de um processo e dos filhos dele. Devolve o passo que falhou, ou null
static const char *abrir(DWORD pid, Captura &c, HRESULT &hr) {
  ActivationParams params = {1, {pid, 0}};
  PROPVARIANT pv; ZeroMemory(&pv, sizeof pv);
  pv.vt = VT_BLOB; pv.blob.cbSize = sizeof params; pv.blob.pBlobData = (BYTE *)&params;
  Handler *h = new Handler; // vive ate o fim: o Windows pode chamar depois do prazo
  IActivateAudioInterfaceAsyncOperation *op = nullptr;
  if (FAILED(hr = activate(kDevice, kIID_IAudioClient, &pv, h, &op))) return "ativar";
  if (WaitForSingleObject(h->done, 8000) != WAIT_OBJECT_0) { hr = E_FAIL; return "espera"; }
  if (op) op->Release();
  if (FAILED(hr = h->hr) || !h->client) return "cliente";
  c.client = h->client;
  WAVEFORMATEX f = {};
  f.wFormatTag = WAVE_FORMAT_PCM; f.nChannels = 2; f.nSamplesPerSec = 48000; f.wBitsPerSample = 16;
  f.nBlockAlign = 4; f.nAvgBytesPerSec = 48000 * 4;
  if (FAILED(hr = c.client->Initialize(AUDCLNT_SHAREMODE_SHARED,
      AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | 0x80000000 /*AUTOCONVERTPCM*/, 200000, 0, &f, nullptr))) return "formato";
  c.ready = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  if (FAILED(hr = c.client->SetEventHandle(c.ready))) return "evento";
  if (FAILED(hr = c.client->GetService(kIID_IAudioCaptureClient, (void **)&c.cap))) return "captura";
  if (FAILED(hr = c.client->Start())) return "iniciar";
  return nullptr;
}
static void fechar(Captura &c) {
  if (c.client) c.client->Stop();
  if (c.cap) c.cap->Release();
  if (c.client) c.client->Release();
  if (c.ready) CloseHandle(c.ready);
}

/* ---------- Todos os programas, menos alguns ---------- */
struct Proc { DWORD pai; std::string nome; };
typedef std::map<DWORD, Proc> Procs;
static std::string minusculo(std::string s) { for (char &c : s) if (c >= 'A' && c <= 'Z') c += 32; return s; }
static ULONGLONG criadoEm(DWORD pid) {
  HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
  if (!h) return 0;
  FILETIME a, b, c, d; ULONGLONG t = 0;
  if (GetProcessTimes(h, &a, &b, &c, &d)) t = ((ULONGLONG)a.dwHighDateTime << 32) | a.dwLowDateTime;
  CloseHandle(h); return t;
}
static Procs processos() {
  Procs r; HANDLE s = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (s == INVALID_HANDLE_VALUE) return r;
  PROCESSENTRY32W e; e.dwSize = sizeof e;
  for (BOOL ok = Process32FirstW(s, &e); ok; ok = Process32NextW(s, &e)) {
    std::string n; for (wchar_t *c = e.szExeFile; *c; c++) n += *c < 128 ? (char)*c : '?';
    r[e.th32ProcessID] = {e.th32ParentProcessID, minusculo(n)};
  }
  CloseHandle(s); return r;
}
// "a" esta acima de "f" na arvore? O Windows reaproveita numeros: um pai de verdade nasceu antes do filho
static bool acima(const Procs &ps, DWORD a, DWORD f) {
  for (int i = 0; i < 64; i++) {
    auto it = ps.find(f);
    if (it == ps.end() || !it->second.pai || it->second.pai == f) return false;
    DWORD pai = it->second.pai; ULONGLONG tp = criadoEm(pai), tf = criadoEm(f);
    if (tp && tf && tp > tf) return false;
    if (pai == a) return true;
    f = pai;
  }
  return false;
}
static bool lerSessoes(std::set<DWORD> &pids) {
  IMMDeviceEnumerator *en = nullptr; IMMDeviceCollection *col = nullptr;
  if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator), (void **)&en))) return false;
  UINT n = 0; bool ok = SUCCEEDED(en->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &col)) && SUCCEEDED(col->GetCount(&n));
  for (UINT i = 0; ok && i < n; i++) {
    IMMDevice *d = nullptr; IAudioSessionManager2 *m = nullptr; IAudioSessionEnumerator *se = nullptr; int k = 0;
    if (SUCCEEDED(col->Item(i, &d)) && SUCCEEDED(d->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr, (void **)&m))
        && SUCCEEDED(m->GetSessionEnumerator(&se)) && SUCCEEDED(se->GetCount(&k))) {
      for (int j = 0; j < k; j++) {
        IAudioSessionControl *c = nullptr; IAudioSessionControl2 *c2 = nullptr; DWORD pid = 0;
        if (SUCCEEDED(se->GetSession(j, &c)) && SUCCEEDED(c->QueryInterface(__uuidof(IAudioSessionControl2), (void **)&c2))
            && c2->IsSystemSoundsSession() != S_OK && SUCCEEDED(c2->GetProcessId(&pid)) && pid) pids.insert(pid);
        if (c2) c2->Release();
        if (c) c->Release();
      }
    }
    if (se) se->Release();
    if (m) m->Release();
    if (d) d->Release();
  }
  if (col) col->Release();
  en->Release(); return ok;
}

static const UINT32 FILA = 9600; // 200 ms
struct Fonte { DWORD pid; Captura c; bool morta = false, tocando = false; UINT32 ini = 0, qtd = 0; short s[FILA * 2]; };
static CRITICAL_SECTION trava;
static std::vector<Fonte *> fontes;
static DWORD pidCanja;
static std::vector<std::string> fora;

static void procurar() {
  std::set<DWORD> pids, evitar, alvos;
  if (!lerSessoes(pids)) return;
  Procs ps = processos();
  EnterCriticalSection(&trava);
  for (Fonte *f : fontes) if (ps.count(f->pid)) pids.insert(f->pid); // continua ouvindo quem so fez uma pausa
  LeaveCriticalSection(&trava);
  evitar.insert(pidCanja);
  for (auto &p : ps) for (auto &n : fora) if (p.second.nome.compare(0, n.size(), n) == 0) evitar.insert(p.first);
  for (DWORD p : pids) {
    if (!ps.count(p) || evitar.count(p) || acima(ps, pidCanja, p)) continue;
    bool serve = true;
    for (DWORD e : evitar) if (acima(ps, p, e)) { serve = false; break; } // levaria junto um programa que deve ficar de fora
    if (serve) alvos.insert(p);
  }
  std::set<DWORD> finais;
  for (DWORD p : alvos) { // capturar um pai ja inclui os filhos: nao repetir
    bool dentro = false;
    for (DWORD q : alvos) if (q != p && acima(ps, q, p)) { dentro = true; break; }
    if (!dentro) finais.insert(p);
  }
  EnterCriticalSection(&trava);
  for (Fonte *f : fontes) if (!finais.erase(f->pid)) f->morta = true;
  LeaveCriticalSection(&trava);
  for (DWORD p : finais) {
    Fonte *f = new Fonte; f->pid = p; HRESULT hr;
    if (abrir(p, f->c, hr)) { fechar(f->c); delete f; continue; }
    fprintf(stderr, "+ %s\n", ps[p].nome.c_str()); fflush(stderr);
    EnterCriticalSection(&trava); fontes.push_back(f); LeaveCriticalSection(&trava);
  }
}
static DWORD WINAPI vigiar(void *) {
  CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  for (;;) { Sleep(500); procurar(); }
}
static void encher(Fonte *f) {
  UINT32 n = 0;
  while (SUCCEEDED(f->c.cap->GetNextPacketSize(&n)) && n) {
    BYTE *d; DWORD fl;
    if (FAILED(f->c.cap->GetBuffer(&d, &n, &fl, nullptr, nullptr))) break;
    for (UINT32 i = 0; i < n; i++) {
      if (f->qtd == FILA) { f->ini = (f->ini + 1) % FILA; f->qtd--; }
      UINT32 p = (f->ini + f->qtd++) % FILA; bool mudo = fl & AUDCLNT_BUFFERFLAGS_SILENT;
      f->s[p * 2] = mudo ? 0 : ((short *)d)[i * 2]; f->s[p * 2 + 1] = mudo ? 0 : ((short *)d)[i * 2 + 1];
    }
    f->c.cap->ReleaseBuffer(n);
  }
}
static int misturar(HANDLE out) {
  InitializeCriticalSection(&trava);
  std::set<DWORD> teste;
  if (!lerSessoes(teste)) return fail("sessoes", E_FAIL);
  procurar();
  CreateThread(nullptr, 0, vigiar, nullptr, 0, nullptr);
  fprintf(stderr, "OK\n"); fflush(stderr);
  LARGE_INTEGER hz, t0, t; QueryPerformanceFrequency(&hz); QueryPerformanceCounter(&t0);
  ULONGLONG enviados = 0; static short saida[4800 * 2]; static int soma[4800 * 2];
  for (;;) {
    Sleep(5); QueryPerformanceCounter(&t);
    ULONGLONG devidos = (ULONGLONG)(t.QuadPart - t0.QuadPart) * 48000 / hz.QuadPart;
    if (devidos - enviados > 48000) enviados = devidos - 480; // o computador dormiu
    EnterCriticalSection(&trava);
    for (size_t i = 0; i < fontes.size();) {
      if (fontes[i]->morta) { fechar(fontes[i]->c); delete fontes[i]; fontes.erase(fontes.begin() + i); }
      else encher(fontes[i++]);
    }
    while (devidos - enviados >= 480) {
      const UINT32 q = 480; ZeroMemory(soma, q * 2 * sizeof(int));
      for (Fonte *f : fontes) {
        if (f->qtd > 4800) { UINT32 corta = f->qtd - 1440; f->ini = (f->ini + corta) % FILA; f->qtd -= corta; }
        if (!f->tocando && f->qtd >= 1440) f->tocando = true; // 30 ms de folga
        if (f->tocando && f->qtd < q) f->tocando = false;
        if (!f->tocando) continue;
        for (UINT32 i = 0; i < q * 2; i++) soma[i] += f->s[((f->ini + i / 2) % FILA) * 2 + i % 2];
        f->ini = (f->ini + q) % FILA; f->qtd -= q;
      }
      for (UINT32 i = 0; i < q * 2; i++) saida[i] = soma[i] > 32767 ? 32767 : soma[i] < -32768 ? -32768 : (short)soma[i];
      enviados += q; DWORD w;
      LeaveCriticalSection(&trava);
      if (!WriteFile(out, saida, q * 4, &w, nullptr)) return 0;
      EnterCriticalSection(&trava);
    }
    LeaveCriticalSection(&trava);
  }
}

int main(int argc, char **argv) {
  if (argc < 2) return fail("argumento", E_INVALIDARG);
  HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  if (FAILED(hr)) return fail("com", hr);
  HMODULE dll = LoadLibraryW(L"Mmdevapi.dll");
  activate = dll ? (ActivateFn)(void *)GetProcAddress(dll, "ActivateAudioInterfaceAsync") : nullptr;
  if (!activate) return fail("mmdevapi", E_NOTIMPL);
  _setmode(_fileno(stdout), _O_BINARY);
  HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
  CreateThread(nullptr, 0, watchStdin, nullptr, 0, nullptr);

  if (argc > 2 && !strcmp(argv[1], "--tudo-menos")) {
    pidCanja = strtoul(argv[2], nullptr, 10);
    for (int i = 3; i < argc; i++) fora.push_back(minusculo(argv[i]));
    return misturar(out);
  }

  DWORD pid = 0;
  GetWindowThreadProcessId((HWND)(uintptr_t)strtoull(argv[1], nullptr, 10), &pid);
  if (!pid) return fail("janela", E_INVALIDARG);
  Captura c;
  if (const char *passo = abrir(pid, c, hr)) return fail(passo, hr);
  fprintf(stderr, "OK\n"); fflush(stderr);
  static BYTE zeros[4 * 48000];
  for (;;) {
    WaitForSingleObject(c.ready, 500);
    UINT32 frames = 0;
    while (SUCCEEDED(hr = c.cap->GetNextPacketSize(&frames)) && frames) {
      BYTE *data; DWORD flags;
      hr = c.cap->GetBuffer(&data, &frames, &flags, nullptr, nullptr);
      if (FAILED(hr)) return fail("buffer", hr);
      DWORD bytes = frames * 4, written = 0;
      if (bytes > sizeof zeros) bytes = sizeof zeros;
      BOOL ok = WriteFile(out, (flags & AUDCLNT_BUFFERFLAGS_SILENT) ? zeros : data, bytes, &written, nullptr);
      c.cap->ReleaseBuffer(frames);
      if (!ok) return 0;
    }
    if (FAILED(hr)) return fail("pacote", hr);
  }
}
