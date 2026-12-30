const { app, BrowserWindow, session, desktopCapturer, ipcMain, clipboard, Menu } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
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
  const m = /(?:telacanja:\/\/|#)entrar\/([a-z]{4}-[a-z]{4}-[a-z]{4}|[a-z0-9]{12})/i.exec(texto)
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

/* ---------- Contas (guardadas neste computador) ---------- */
const arquivo = () => path.join(app.getPath('userData'), 'contas.json');
function ler() {
  try { return JSON.parse(fs.readFileSync(arquivo(), 'utf8')); } catch { return { contas: [], atual: null }; }
}
function gravar(d) {
  const tmp = arquivo() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d));
  fs.renameSync(tmp, arquivo());
}
const embaralhar = (senha, sal) => new Promise((ok, erro) =>
  crypto.scrypt(senha, Buffer.from(sal, 'hex'), 32, (e, k) => (e ? erro(e) : ok(k))));
const chave = nome => nome.trim().toLocaleLowerCase('pt-BR');
const publica = c => ({ id: c.id, nome: c.nome, foto: c.foto || null, amigos: c.amigos || [] });
const fotoValida = f => (typeof f === 'string' && f.length < 15000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f) ? f : null);
function novoId() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 12 }, () => letras[crypto.randomInt(letras.length)]).join('');
}

ipcMain.handle('conta:atual', () => {
  const d = ler();
  const c = d.contas.find(x => x.id === d.atual);
  return { conta: c ? publica(c) : null, temConta: d.contas.length > 0 };
});
ipcMain.handle('conta:criar', async (_e, nome, senha) => {
  nome = String(nome).trim(); senha = String(senha);
  if (nome.length < 2 || nome.length > 24) return { erro: 'O nome precisa ter de 2 a 24 letras.' };
  if (senha.length < 4) return { erro: 'A senha precisa ter pelo menos 4 caracteres.' };
  if (ler().contas.some(c => chave(c.nome) === chave(nome))) return { erro: 'Já existe uma conta com esse nome neste computador.' };
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = (await embaralhar(senha, sal)).toString('hex');
  const d = ler();
  const conta = { id: novoId(), nome, sal, hash, amigos: [] };
  d.contas.push(conta); d.atual = conta.id; gravar(d);
  return { conta: publica(conta) };
});
ipcMain.handle('conta:entrar', async (_e, nome, senha) => {
  const c = ler().contas.find(x => chave(x.nome) === chave(String(nome)));
  if (!c) return { erro: 'Não achei essa conta neste computador. Confira o nome ou crie uma conta.' };
  const k = await embaralhar(String(senha), c.sal);
  if (!crypto.timingSafeEqual(k, Buffer.from(c.hash, 'hex'))) return { erro: 'Senha errada. Tente de novo.' };
  const d = ler(); d.atual = c.id; gravar(d);
  return { conta: publica(c) };
});
ipcMain.handle('conta:sair', () => { const d = ler(); d.atual = null; gravar(d); });
ipcMain.handle('conta:amigos', (_e, amigos) => {
  const d = ler();
  const c = d.contas.find(x => x.id === d.atual);
  if (!c || !Array.isArray(amigos)) return;
  c.amigos = amigos.slice(0, 200).map(a => ({ id: String(a.id), nome: String(a.nome).slice(0, 24), foto: fotoValida(a.foto) }));
  gravar(d);
});
ipcMain.handle('conta:perfil', (_e, nome, foto) => {
  nome = String(nome).trim();
  if (nome.length < 2 || nome.length > 24) return { erro: 'O nome precisa ter de 2 a 24 letras.' };
  const d = ler();
  const c = d.contas.find(x => x.id === d.atual);
  if (!c) return { erro: 'Entre na sua conta de novo.' };
  if (d.contas.some(x => x !== c && chave(x.nome) === chave(nome))) return { erro: 'Já existe uma conta com esse nome neste computador.' };
  c.nome = nome; c.foto = fotoValida(foto); gravar(d);
  return { conta: publica(c) };
});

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
