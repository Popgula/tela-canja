const { app, BrowserWindow, session, desktopCapturer, ipcMain, clipboard, Menu, net, shell } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const teste = !app.isPackaged;
if (teste && process.env.TC_DADOS) app.setPath('userData', process.env.TC_DADOS);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win = null;
let conviteInicial = null;
let fonteEscolhida = null;
let ajudante = null;

/* ---------- Convites ---------- */
const acharConvite = texto => {
  texto = String(texto || '');
  const m = /(?:telacanja:\/\/|#)entrar\/([a-z]{4}-[a-z]{4}-[a-z]{4})/i.exec(texto)
    || /^\s*([a-z]{4}-[a-z]{4}-[a-z]{4})\s*$/i.exec(texto);
  return m ? m[1].toLowerCase() : null;
};
const conviteDosArgs = args => args.map(acharConvite).find(Boolean) || null;

if (!teste && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, args) => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  const id = conviteDosArgs(args);
  if (id) win.webContents.send('convite', id);
});
conviteInicial = conviteDosArgs(process.argv);

/* ---------- Perfil: so nome e foto, guardados neste computador ---------- */
const arquivo = () => path.join(app.getPath('userData'), 'perfil.json');
const antigo = () => path.join(app.getPath('userData'), 'contas.json');
const fotoValida = f => (typeof f === 'string' && f.length < 15000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f) ? f : null);
function gravar(perfil) {
  const tmp = arquivo() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(perfil)); fs.renameSync(tmp, arquivo());
}
ipcMain.handle('perfil:ler', () => {
  try { return JSON.parse(fs.readFileSync(arquivo(), 'utf8')); } catch {}
  try { // versoes antigas: aproveita nome e foto e apaga senha e lista de amigos
    const d = JSON.parse(fs.readFileSync(antigo(), 'utf8'));
    const c = d.contas.find(x => x.id === d.atual) || d.contas[0];
    const perfil = c ? { nome: c.nome, foto: fotoValida(c.foto) } : null;
    if (perfil) gravar(perfil);
    fs.unlinkSync(antigo()); return perfil;
  } catch { return null; }
});
ipcMain.handle('perfil:salvar', (_e, nome, foto) => gravar({ nome: String(nome).trim().slice(0, 24), foto: fotoValida(foto) }));

/* ---------- Versao nova ---------- */
const BAIXAR = 'https://github.com/Popgula/tela-canja/releases/latest/download/Instalar-Tela-Canja.exe';
ipcMain.handle('versao:nova', async () => {
  if (teste) return null;
  try {
    const r = await net.fetch('https://api.github.com/repos/Popgula/tela-canja/releases/latest');
    const nova = /^v(\d+)\.(\d+)\.(\d+)$/.exec((await r.json()).tag_name), v = app.getVersion().split('.').map(Number);
    if (!nova) return null;
    const n = nova.slice(1).map(Number), i = n.findIndex((x, k) => x !== v[k]);
    return i >= 0 && n[i] > v[i] ? n.join('.') : null;
  } catch { return null; }
});
ipcMain.handle('versao:baixar', () => shell.openExternal(BAIXAR));

/* ---------- Diversos ---------- */
ipcMain.handle('config', () => ({ convite: conviteInicial, servidor: teste ? process.env.TC_SERVIDOR || null : null }));
ipcMain.handle('convite:copiar', (_e, texto) => clipboard.writeText(String(texto).slice(0, 500)));
ipcMain.handle('convite:colado', () => acharConvite(clipboard.readText()));

// Consumo do aplicativo inteiro (todos os processos dele)
ipcMain.handle('consumo', () => {
  const ps = app.getAppMetrics();
  return {
    ram: ps.reduce((t, p) => t + (p.memory.privateBytes || p.memory.workingSetSize), 0) / 1024,
    cpu: ps.reduce((t, p) => t + p.cpu.percentCPUUsage, 0)
  };
});

/* ---------- Tela ---------- */
ipcMain.handle('fontes', async () => {
  const minha = win.getMediaSourceId().split(':')[1];
  const lista = await desktopCapturer.getSources({
    types: ['window', 'screen'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true
  });
  return lista.filter(f => f.id.split(':')[1] !== minha || f.id.startsWith('screen')).map(f => ({
    id: f.id, nome: f.name, tipo: f.id.startsWith('screen') ? 'tela' : 'janela',
    mini: f.thumbnail.isEmpty() ? null : 'data:image/jpeg;base64,' + f.thumbnail.toJPEG(75).toString('base64'),
    icone: f.appIcon && !f.appIcon.isEmpty() ? f.appIcon.toDataURL() : null
  }));
});
ipcMain.handle('fonte:escolher', (_e, id, nome, comSistema) => {
  fonteEscolhida = { video: { id: String(id), name: String(nome) } };
  if (comSistema && String(id).startsWith('screen') && process.platform === 'win32') fonteEscolhida.audio = 'loopback';
});
ipcMain.handle('fonte:proteger', (_e, id) => {
  // Ao mostrar a tela inteira, esconde o proprio aplicativo da captura (evita o efeito de espelho infinito)
  win.setContentProtection(String(id).startsWith('screen'));
});

/* ---------- Som: janela = so o programa dela; tela inteira = o computador, menos este aplicativo ---------- */
function pararSom() {
  if (!ajudante) return;
  const a = ajudante; ajudante = null;
  a.stdout.removeAllListeners('data');
  a.stdin.end();
  setTimeout(() => a.kill(), 500);
}
function comandoSom(alvo) {
  if (teste && process.env.TC_SOM) return ['node', [process.env.TC_SOM, ...alvo]];
  if (process.platform !== 'win32') return null;
  const base = app.isPackaged ? process.resourcesPath : __dirname;
  return [path.join(base, 'bin', 'janela-audio.exe'), alvo];
}
ipcMain.handle('som:iniciar', (_e, id) => new Promise(ok => {
  pararSom();
  const [tipo, janela] = String(id).split(':');
  const alvo = tipo === 'screen' ? ['--exceto', String(process.pid)] : /^\d+$/.test(janela) ? [janela] : null;
  const cmd = alvo && comandoSom(alvo);
  if (!cmd) return ok({ erro: 'indisponivel' });
  const p = spawn(cmd[0], cmd[1], { windowsHide: true });
  ajudante = p;
  let sobra = Buffer.alloc(0), aviso = '';
  const prazo = setTimeout(() => ok({ erro: 'sem resposta' }), 10000);
  p.stdin.on('error', () => {});
  p.on('error', e => { clearTimeout(prazo); ok({ erro: e.message }); });
  p.stderr.on('data', t => {
    aviso += t;
    if (aviso.includes('OK')) { clearTimeout(prazo); ok({ ok: true }); }
  });
  p.on('exit', () => {
    clearTimeout(prazo); ok({ erro: aviso.trim() || 'encerrado' });
    if (ajudante === p) { ajudante = null; if (win && !win.isDestroyed()) win.webContents.send('som:fim'); }
  });
  p.stdout.on('data', b => {
    if (sobra.length) b = Buffer.concat([sobra, b]);
    const util = b.length - (b.length % 4);
    sobra = Buffer.from(b.subarray(util));
    if (util && win && !win.isDestroyed()) win.webContents.send('som:dados', new Uint8Array(b.subarray(0, util)));
  });
}));
ipcMain.handle('som:parar', () => pararSom());
ipcMain.handle('tela:parar', () => { pararSom(); win.setContentProtection(false); });

/* ---------- Janela ---------- */
function abrir() {
  win = new BrowserWindow({
    width: 1240, height: 780, minWidth: 820, minHeight: 560, show: false,
    title: 'Tela Canja', backgroundColor: '#14191a', icon: path.join(__dirname, 'icone.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#14191a', symbolColor: '#a9b7b3', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('closed', () => { pararSom(); win = null; });
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const s = session.defaultSession;
  s.setPermissionRequestHandler((_w, perm, ok) => ok(['display-capture', 'fullscreen', 'media'].includes(perm)));
  s.setDisplayMediaRequestHandler((_req, ok) => {
    const f = fonteEscolhida; fonteEscolhida = null;
    ok(f || {});
  });
  abrir();
});
app.on('window-all-closed', () => app.quit());
