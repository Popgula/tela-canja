'use strict';
const $ = id => document.getElementById(id);
const PREFIXO = 'telacanja-v2-';
const membros = new Map();   // id -> { id, nome, conn, stream, recebendo, enviando, bloco }
let eu = null, peer = null, servidor = null, convitePendente = null;
let meu = { stream: null };   // { stream, video, fonte, qualidade }
let focoId = null;

/* ---------- Utilidades ---------- */
function avisar(texto, acao) {
  const d = document.createElement('div');
  d.className = 'aviso'; d.append(texto);
  if (acao) {
    const b = document.createElement('button');
    b.className = 'principal'; b.textContent = acao.nome;
    b.onclick = () => { d.remove(); acao.fazer(); };
    d.append(b);
  }
  $('avisos').append(d);
  setTimeout(() => d.remove(), acao ? 15000 : 4500);
}
const CORES = ['#7cc4b8', '#f0a58f', '#a9c77a', '#e6b8d6', '#8fbbe6', '#e8cf7a'];
const fotoValida = f => (typeof f === 'string' && f.length < 15000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f) ? f : null);
function pintar(el, id, nome, foto) {
  el.classList.toggle('comfoto', !!foto);
  el.style.backgroundImage = foto ? `url(${foto})` : '';
  if (foto) { el.textContent = ''; return; }
  let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  el.style.setProperty('--cor', CORES[n % CORES.length]);
  el.textContent = (Array.from(nome || '?')[0] || '?').toLocaleUpperCase('pt-BR');
}
// Aceita o link ou o codigo da sala, com ou sem tracos, maiusculo ou nao
const CODIGO = /^[a-z]{4}-[a-z]{4}-[a-z]{4}$/;
function lerConvite(t) {
  t = String(t || '').trim().toLowerCase();
  const m = /entrar\/([a-z]{4}-[a-z]{4}-[a-z]{4})/.exec(t);
  if (m) return m[1];
  const l = t.replace(/[\s-]/g, '');
  return /^[a-z]{12}$/.test(l) ? l.match(/.{4}/g).join('-') : null;
}
document.querySelectorAll('[data-fechar]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d => d.addEventListener('mousedown', e => { if (e.target === d) d.close(); }));

/* ---------- Entrada e página inicial ---------- */
// O id muda a cada vez que o app abre: serve so para as conexoes desta vez
function novoId() {
  const L = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = '';
  while (c.length < 12) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 248) c += L[n % 31]; }
  return c;
}
const nomeRuim = n => (n.length < 2 ? 'Escreva seu nome, com pelo menos 2 letras.' : null);
// O nome fica na propria pagina inicial e e salvo assim que muda
async function guardarNome() {
  const nome = $('nome').value.trim();
  if (nomeRuim(nome) || nome === eu.nome) return;
  eu.nome = nome; mostrarPerfil(); await canja.salvarPerfil(nome, eu.foto);
}
function temNome() {
  const erro = nomeRuim($('nome').value.trim());
  $('erroNome').textContent = erro || '';
  if (erro) $('nome').focus(); else guardarNome();
  return !erro;
}
$('nome').onchange = guardarNome;
$('nome').oninput = () => { $('erroNome').textContent = ''; pintar($('avatarInicio'), eu.id, $('nome').value.trim(), eu.foto); };
function iniciar(perfil) {
  eu = { id: novoId(), nome: perfil?.nome || '', foto: fotoValida(perfil?.foto) };
  mostrarPerfil(); mostrarPagina(); ligar();
}
function mostrarPagina() { $('inicio').hidden = !!codigo; $('app').hidden = !codigo; }
function erroInicio(t) { $('erroEntrar').textContent = t; entrando(false); if (codigo) avisar(t); }
function entrando(sim) {
  $('botaoEntrar').disabled = $('criarSala').disabled = sim;
  $('botaoEntrar').textContent = sim ? 'Entrando...' : 'Entrar na sala';
}

/* ---------- Perfil ---------- */
let novaFoto = null;
function mostrarPerfil() {
  $('meuNome').textContent = $('nome').value = eu.nome;
  pintar($('meuAvatar'), eu.id, eu.nome, eu.foto); pintar($('avatarInicio'), eu.id, eu.nome, eu.foto);
}
function previa() { pintar($('previaFoto'), eu.id, $('novoNome').value || eu.nome, novaFoto); $('tirarFoto').hidden = !novaFoto; }
for (const b of document.querySelectorAll('[data-perfil]')) b.onclick = () => { novaFoto = eu.foto; $('novoNome').value = codigo ? eu.nome : $('nome').value.trim(); $('erroPerfil').textContent = ''; previa(); $('dlgPerfil').showModal(); };
$('novoNome').oninput = previa;
$('escolherFoto').onclick = () => $('arquivoFoto').click();
$('tirarFoto').onclick = () => { novaFoto = null; previa(); };
$('arquivoFoto').onchange = async () => {
  const f = $('arquivoFoto').files[0]; $('arquivoFoto').value = '';
  if (!f) return;
  try { novaFoto = await reduzirFoto(f); $('erroPerfil').textContent = ''; previa(); }
  catch { $('erroPerfil').textContent = 'Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.'; }
};
// Corta no centro e reduz: a foto viaja direto para os amigos, entao precisa ser pequena
async function reduzirFoto(f) {
  const img = await createImageBitmap(f), l = Math.min(img.width, img.height);
  for (const [lado, q] of [[160, .85], [160, .7], [128, .7], [96, .6]]) {
    const c = document.createElement('canvas'); c.width = c.height = lado;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, lado, lado); x.imageSmoothingQuality = 'high';
    x.drawImage(img, (img.width - l) / 2, (img.height - l) / 2, l, l, 0, 0, lado, lado);
    const d = c.toDataURL('image/jpeg', q);
    if (fotoValida(d)) return d;
  }
  throw new Error('foto');
}
$('formPerfil').onsubmit = async e => {
  e.preventDefault();
  const nome = $('novoNome').value.trim();
  if (nomeRuim(nome)) { $('erroPerfil').textContent = nomeRuim(nome); return; }
  await canja.salvarPerfil(nome, novaFoto);
  eu.nome = nome; eu.foto = novaFoto;
  $('dlgPerfil').close(); mostrarPerfil(); desenharPalco();
  membros.forEach(m => { if (m.conn.open) mandarPerfil(m); });
};
const mandarPerfil = m => m.conn.send({ t: 'perfil', nome: eu.nome, foto: eu.foto || null });

/* ---------- Quem está na sala ---------- */
function desenharPessoas() {
  const todos = [{ id: eu.id, nome: eu.nome + ' (você)', foto: eu.foto, stream: meu.stream }, ...[...membros.values()].filter(m => m.conn.open && m.nome)];
  $('pessoas').replaceChildren(...todos.map(p => {
    const li = document.createElement('li'), av = document.createElement('span'), n = document.createElement('span');
    av.className = 'avatar'; pintar(av, p.id, p.nome, p.foto); n.className = 'nome'; n.textContent = p.nome; li.append(av, n);
    if (p.stream) { const b = document.createElement('b'); b.textContent = 'ao vivo'; li.append(b); }
    return li;
  }));
}

// Resposta de quem assiste: som estereo e video que ja comeca nitido, em vez de subir aos poucos
function melhorarSdp(sdp, kbps) {
  kbps = Math.min(30000, Math.max(2000, kbps));
  const extra = `x-google-start-bitrate=${Math.round(kbps * .6)};x-google-min-bitrate=1000;x-google-max-bitrate=${kbps}`;
  return sdp.split(/(?=^m=)/m).map(parte => {
    if (parte.startsWith('m=audio')) return parte.replace(/(a=fmtp:\d+ [^\r\n]*useinbandfec=1)/g, '$1;stereo=1;maxaveragebitrate=128000');
    if (!parte.startsWith('m=video')) return parte;
    for (const [, pt] of [...parte.matchAll(/^a=rtpmap:(\d+) (?:H264|VP8|VP9|AV1)\/90000/gm)]) {
      const linha = new RegExp(`^(a=fmtp:${pt} [^\\r\\n]*)`, 'm');
      parte = linha.test(parte) ? parte.replace(linha, '$1;' + extra) : parte.replace(new RegExp(`^(a=rtpmap:${pt} [^\\r\\n]*)`, 'm'), `$1\r\na=fmtp:${pt} ${extra}`);
    }
    return parte;
  }).join('');
}

/* ---------- Ligação com o servidor de encontro ---------- */
const situacao = t => { $('situacao').textContent = t; $('situacaoInicio').textContent = t === 'Online' ? '' : t; };
function ligar() {
  situacao('Conectando...');
  const p = peer = new Peer(PREFIXO + eu.id, servidor || {});
  p.on('open', () => {
    if (p !== peer) return;
    situacao('Online');
    cuidarDaPorta();
    if (querCriar) { querCriar = false; criarSala(); }
    else if (convitePendente) { const c = convitePendente; convitePendente = null; entrarNaSala(c); }
  });
  p.on('connection', conn => receber(conn));
  p.on('call', call => {
    const m = membros.get(call.peer.slice(PREFIXO.length));
    if (!m) return call.close();
    if (m.recebendo) m.recebendo.close();
    m.recebendo = call;
    call.on('stream', s => { if (m.recebendo === call && m.stream !== s) { m.stream = s; focoId = m.id; desenharPalco(); } });
    call.on('close', () => { if (m.recebendo === call) semImagem(m); });
    call.answer(undefined, { sdpTransform: sdp => melhorarSdp(sdp, +call.metadata?.kbps || 8000) });
  });
  p.on('disconnected', () => {
    if (p !== peer) return;
    situacao('Reconectando...');
    setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 2000);
  });
  p.on('error', e => {
    if (p !== peer) return;
    if (e.type === 'peer-unavailable') {
      const id = String(e.message).match(/telacanja-v2-([a-z0-9-]+)/)?.[1] || '';
      if (id.startsWith('sala-')) { if (procurando === id.slice(5)) { procurando = null; erroInicio('Essa sala não existe mais ou o código está errado.'); } return; }
      const m = membros.get(id);
      if (m && !m.conn?.open) tirar(m);
      return;
    }
    if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      situacao('Sem conexão. Tentando de novo...');
      // Nao derruba a sala: as conexoes entre as pessoas continuam mesmo sem o servidor de encontro
      setTimeout(() => { if (p !== peer) return; if (p.destroyed) ligar(); else if (p.disconnected) p.reconnect(); }, 4000);
    }
  });
}

/* ---------- Sala: cada pessoa se conecta a todas as outras ---------- */
// O codigo pertence a sala. Uma pessoa por vez cuida da "porta": quem digita o codigo
// fala com ela e recebe o contato para entrar. Se essa pessoa sai, outra assume o mesmo codigo.
let codigo = null, porta = null, procurando = null, querCriar = false;
function novoCodigo() {
  const L = 'abcdefghjkmnpqrstuvwxyz'; let c = '';
  while (c.length < 12) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 253) c += L[n % 23]; }
  return c.match(/.{4}/g).join('-');
}
function usarCodigo(c) { codigo = c; mostrarCodigo(); mostrarPagina(); if (c) { entrando(false); $('formEntrar').reset(); $('erroEntrar').textContent = ''; convidado(null); desenharPalco(); } }
function criarSala() {
  if (codigo || !temNome()) return;
  if (!peer?.open) { querCriar = true; return entrando(true); }
  fecharPorta(); usarCodigo(novoCodigo()); cuidarDaPorta();
}
$('criarSala').onclick = criarSala;
function fecharPorta() { const p = porta; porta = null; p?.destroy(); }
function cuidarDaPorta() {
  if (porta || !codigo || !eu || !peer?.open) return;
  const abertos = [...membros.values()].filter(m => m.conn.open);
  if (abertos.some(m => m.porta || m.id < eu.id)) return;
  const p = porta = new Peer(PREFIXO + 'sala-' + codigo, servidor || {});
  const repetir = () => { if (p !== porta) return; fecharPorta(); setTimeout(cuidarDaPorta, 4000); };
  p.on('open', () => { if (p === porta) membros.forEach(m => { if (m.conn.open) m.conn.send({ t: 'porta', aberta: true }); }); });
  p.on('connection', c => { const dizer = () => { if (p === porta && eu && c.open) c.send({ id: eu.id }); }; c.on('open', dizer); c.on('data', dizer); });
  p.on('disconnected', () => setTimeout(() => { if (p === porta && !p.destroyed && p.disconnected) p.reconnect(); }, 2000));
  p.on('error', e => { if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) repetir(); });
}
// A primeira mensagem as vezes se perde logo que a conexao abre: repete ate o outro lado responder
function insistir(precisa, fazer, vezes = 12) {
  if (!vezes || !precisa()) return;
  fazer(); setTimeout(() => insistir(precisa, fazer, vezes - 1), 500);
}
function entrarNaSala(c) {
  if (!CODIGO.test(c)) return;
  if (codigo) { if (c !== codigo) avisar('Saia desta sala para entrar em outra.'); return; }
  if (!temNome()) return;
  $('erroEntrar').textContent = ''; entrando(true);
  if (!peer?.open) { convitePendente = c; return; }
  if (procurando) return;
  procurando = c;
  const conn = peer.connect(PREFIXO + 'sala-' + c, { serialization: 'json', reliable: true });
  conn.on('open', () => insistir(() => procurando === c && conn.open, () => conn.send({ t: 'quem' })));
  conn.on('data', d => {
    if (procurando !== c) return;
    procurando = null; conn.close();
    if (/^[a-z0-9]{12}$/.test(d?.id) && d.id !== eu.id) conectar(d.id, null, true); else erroInicio('Não consegui entrar nessa sala. Tente de novo.');
  });
  setTimeout(() => { if (procurando === c) { procurando = null; conn.close(); erroInicio('Não consegui conectar com a sala. A rede de um de vocês pode estar bloqueando.'); } }, 20000);
}
function conectar(id, nome, principal) {
  const conn = peer.connect(PREFIXO + id, { serialization: 'json', reliable: true, metadata: { nome: eu.nome } });
  if (!conn) return;
  const m = { id, nome, conn }; membros.set(id, m);
  preparar(m, conn, principal);
  setTimeout(() => {
    if (membros.get(id) === m && !conn.open) { tirar(m); if (codigo) avisar('Não consegui conectar com uma pessoa da sala.'); }
  }, 20000);
  desenharPalco();
}
function receber(conn) {
  const id = conn.peer.slice(PREFIXO.length);
  if (!conn.peer.startsWith(PREFIXO) || !eu || !codigo) { conn.on('open', () => conn.close()); return; }
  const antigo = membros.get(id);
  // Os dois clicaram ao mesmo tempo: fica valendo a ligacao de quem tem o menor codigo
  if (antigo && !antigo.conn.open && eu.id < id) { conn.on('open', () => conn.close()); return; }
  if (antigo) tirar(antigo, true);
  const m = { id, nome: String(conn.metadata?.nome || 'Amigo').slice(0, 24), conn };
  membros.set(id, m); preparar(m, conn, false);
}
function preparar(m, conn, principal) {
  const vale = () => membros.get(m.id) === m && m.conn === conn;
  conn.on('open', () => {
    if (!vale()) return conn.close();
    insistir(() => vale() && conn.open && !m.ouviu, () => conn.send({ t: 'oi', nome: eu.nome, codigo, porta: !!porta?.open, sala: [...membros.values()].filter(x => x !== m && x.conn.open).map(x => x.id) }));
    if (meu.stream) enviarPara(m);
    desenharPalco();
  });
  conn.on('data', d => {
    if (!vale() || !d) return;
    if (d.t === 'ouvi') { if (!m.ouviu) { m.ouviu = true; mandarPerfil(m); } }
    else if (d.t === 'oi') {
      conn.send({ t: 'ouvi' });
      if (m.disseOi) return;
      m.disseOi = true;
      m.nome = String(d.nome || 'Amigo').slice(0, 24);
      m.porta = !!d.porta;
      if (principal && !codigo) { if (!CODIGO.test(d.codigo)) { tirar(m); return erroInicio('Essa sala já foi fechada.'); } usarCodigo(d.codigo); }
      avisar(principal ? 'Você entrou na sala de ' + m.nome + '.' : m.nome + ' entrou na sala.');
      if (principal && Array.isArray(d.sala)) d.sala.filter(i => /^[a-z0-9]{12}$/.test(i) && i !== eu.id && !membros.has(i)).forEach(i => conectar(i, null, false));
      desenharPalco();
    } else if (d.t === 'porta') { m.porta = !!d.aberta;
    } else if (d.t === 'perfil') {
      m.nome = String(d.nome || 'Amigo').slice(0, 24); m.foto = fotoValida(d.foto);
      desenharPalco();
    } else if (d.t === 'qualidade') { m.limite = Math.min(2160, Math.max(0, +d.altura || 0)); desenharPalco();
    } else if (d.t === 'quero') { m.querAltura = Math.max(0, +d.altura || 0); ajustarEnvio(m);
    } else if (d.t === 'parou') { m.recebendo?.close(); semImagem(m); }
    else if (d.t === 'tchau') { tirar(m); avisar(m.nome + ' saiu.'); }
  });
  conn.on('close', () => { if (vale()) { tirar(m); if (m.nome) avisar(m.nome + ' saiu.'); } });
  conn.on('error', () => {});
}
function semImagem(m) { m.stream = null; m.recebendo = null; if (focoId === m.id) focoId = null; desenharPalco(); }
function tirar(m, quieto) {
  if (membros.get(m.id) === m) membros.delete(m.id);
  m.enviando?.close(); const r = m.recebendo; m.recebendo = null; r?.close(); m.conn?.close();
  m.stream = null; m.bloco?.remove(); if (focoId === m.id) focoId = null;
  if (!quieto) {
    desenharPalco();
    // Sem codigo: a entrada nao deu certo e continua na pagina inicial
    if (!codigo) { if (!$('erroEntrar').textContent) erroInicio('Não consegui entrar na sala. Tente de novo.'); } else cuidarDaPorta();
  }
}
// Quem sai volta para a pagina inicial. A sala existe enquanto houver alguem nela:
// quando a ultima pessoa sai, ninguem mais cuida da porta e o codigo deixa de valer
async function sairDaSala() {
  pararTransmissao(); fecharPorta();
  const todos = [...membros.values()];
  todos.forEach(m => { if (m.conn.open) m.conn.send({ t: 'tchau' }); membros.delete(m.id); m.bloco?.remove(); });
  if (document.fullscreenElement) document.exitFullscreen();
  usarCodigo(null);
  await new Promise(r => setTimeout(r, todos.length ? 150 : 0));
  todos.forEach(m => tirar(m, true));
}
$('sairSala').onclick = sairDaSala;
window.addEventListener('beforeunload', () => membros.forEach(m => { if (m.conn.open) m.conn.send({ t: 'tchau' }); }));

/* ---------- Transmissão ---------- */
const QUALIDADES = [
  ['720-30', '720p, 30 quadros', 4], ['720-60', '720p, 60 quadros', 6], ['1080-30', '1080p, 30 quadros', 8],
  ['1080-60', '1080p, 60 quadros', 12], ['1440-60', '1440p, 60 quadros', 20]
];
const mbps = q => QUALIDADES.find(x => x[0] === q)[2];
const alturaDe = q => +q.split('-')[0];
let qualidade = localStorage.getItem('qualidade2');
if (!QUALIDADES.some(x => x[0] === qualidade)) qualidade = '1080-60';
const limites = q => { const [a, f] = q.split('-').map(Number); return { width: { max: Math.round(a * 16 / 9) }, height: { max: a }, frameRate: { ideal: f, max: f } }; };

function enviarPara(m) {
  m.enviando?.close();
  const call = m.enviando = peer.call(PREFIXO + m.id, meu.stream, { metadata: { kbps: Math.round(mbps(meu.qualidade) * 1000) } });
  if (!call) return;
  const pc = call.peerConnection;
  // H.264 primeiro: as placas de video costumam codificar sozinhas, aliviando o processador
  for (const t of pc.getTransceivers()) {
    if (t.sender.track?.kind !== 'video') continue;
    const cs = RTCRtpReceiver.getCapabilities('video').codecs;
    const envia = new Set(RTCRtpSender.getCapabilities('video').codecs.map(c => c.mimeType + c.sdpFmtpLine));
    // Perfil "High" (64...) entrega mais nitidez com os mesmos dados
    const h = cs.filter(c => /h264/i.test(c.mimeType) && envia.has(c.mimeType + c.sdpFmtpLine))
      .sort((a, b) => /profile-level-id=64/i.test(b.sdpFmtpLine) - /profile-level-id=64/i.test(a.sdpFmtpLine));
    try { t.setCodecPreferences([...h, ...cs.filter(c => !h.includes(c))]); } catch {}
  }
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'connected') ajustarEnvio(m); });
  avisarQualidade(m);
}
const avisarQualidade = m => { if (m.conn.open && meu.stream) m.conn.send({ t: 'qualidade', altura: alturaDe(meu.qualidade) }); };
const envioDeVideo = m => m.enviando?.peerConnection?.getSenders().find(x => x.track?.kind === 'video');
function ajustarEnvio(m) {
  const s = envioDeVideo(m); if (!s || !meu.stream) return;
  const p = s.getParameters(); if (!p.encodings?.length) return;
  // Cada pessoa recebe a sua propria versao: quem assiste pode pedir uma resolucao menor so para si
  const real = meu.video.getSettings().height || alturaDe(meu.qualidade);
  const altura = Math.min(real, m.querAltura || real), corte = altura / real, e = p.encodings[0];
  e.scaleResolutionDownBy = Math.max(1, real / altura);
  e.maxBitrate = Math.max(8e5, mbps(meu.qualidade) * 1e6 * (corte < 1 ? Math.pow(corte, 1.5) : 1));
  e.maxFramerate = +meu.qualidade.split('-')[1];
  p.degradationPreference = 'maintain-resolution'; // na falta de internet, perde quadros antes de borrar
  s.setParameters(p).catch(e => console.warn(e));
}

// Mesa de som: a trilha enviada e sempre a mesma; trocar de janela so troca o que entra nela
let mesa = null;
canja.aoReceberSom(b => { if (mesa?.fila) { const s = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); mesa.fila.port.postMessage(s, [s.buffer]); } });
canja.aoFimDoSom(() => { if (meu.stream) avisar('O som parou. A imagem continua.'); });
function abrirMesa() {
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  const ganho = ctx.createGain(), saida = ctx.createMediaStreamDestination(); ganho.connect(saida);
  ganho.gain.value = $('somVivo').checked ? 1 : 0;
  return { ctx, ganho, saida, entrada: null, trilha: null, fila: null };
}
function soltarEntrada() { mesa.entrada?.disconnect(); mesa.trilha?.stop(); mesa.entrada = mesa.trilha = mesa.fila = null; }
function entrarTrilha(t) { soltarEntrada(); mesa.trilha = t; mesa.entrada = mesa.ctx.createMediaStreamSource(new MediaStream([t])); mesa.entrada.connect(mesa.ganho); }
async function somDaFonte(fonte) {
  soltarEntrada();
  if (!mesa.pronta) { await mesa.ctx.audioWorklet.addModule('som-worklet.js'); mesa.pronta = true; }
  mesa.fila = mesa.entrada = new AudioWorkletNode(mesa.ctx, 'fila-de-som', { numberOfInputs: 0, outputChannelCount: [2] });
  mesa.entrada.connect(mesa.ganho);
  const r = await canja.iniciarSom(fonte.id);
  if (!r.erro) return true;
  console.warn('som', r.erro); soltarEntrada();
  if (fonte.tipo !== 'tela') return false;
  try { // plano B da tela inteira: som completo do computador
    await canja.escolherFonte(fonte.id, fonte.nome, true);
    const s = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
    s.getVideoTracks().forEach(t => t.stop());
    if (!s.getAudioTracks()[0]) return false;
    entrarTrilha(s.getAudioTracks()[0]); return true;
  } catch { return false; }
}

// Serve para comecar e para trocar de tela sem derrubar quem esta assistindo
async function comecar(fonte, q, comSom) {
  const trocando = !!meu.stream;
  let nova;
  try {
    if (canja.web) nova = await canja.capturar(limites(q));
    else {
      await canja.escolherFonte(fonte.id, fonte.nome, false);
      nova = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: limites(q) });
    }
  } catch (e) {
    if (e.name === 'NotAllowedError' && canja.web) return;
    console.warn(e); return avisar('Não consegui mostrar essa tela. Ela pode ter sido fechada.');
  }
  if (trocando && !meu.stream) return nova.getTracks().forEach(t => t.stop()); // parou enquanto escolhia
  const video = nova.getVideoTracks()[0], antigo = meu.video;
  video.contentHint = 'motion';
  video.onended = () => { if (meu.video === video) pararTransmissao(); };
  mesa ??= abrirMesa();
  if (trocando) {
    meu.stream.removeTrack(antigo); meu.stream.addTrack(video);
    Object.assign(meu, { video, fonte, qualidade: q });
    membros.forEach(m => { envioDeVideo(m)?.replaceTrack(video).then(() => ajustarEnvio(m)).catch(e => console.warn(e)); });
    antigo.stop(); membros.forEach(avisarQualidade);
  } else {
    meu = { stream: new MediaStream([video, mesa.saida.stream.getAudioTracks()[0]]), video, fonte, qualidade: q };
    focoId = eu.id;
    membros.forEach(m => { if (m.conn.open) enviarPara(m); });
  }
  desenharPalco();
  if (canja.web) {
    const som = nova.getAudioTracks()[0];
    if (som) entrarTrilha(som); else { soltarEntrada(); avisar('Transmitindo sem som. Para ter som, marque a opção de áudio na janela do navegador.'); }
  } else {
    canja.protegerFonte(fonte.id);
    if (!comSom) { soltarEntrada(); canja.pararSom(); }
    else if (!await somDaFonte(fonte) && meu.stream) avisar('Não deu para pegar o som. A imagem vai sem som.');
  }
}
async function mudarQualidade(q) {
  qualidade = q; localStorage.setItem('qualidade2', q);
  if (!meu.stream) return;
  meu.qualidade = q; desenharOpcoes();
  try { await meu.video.applyConstraints(limites(q)); } catch (e) { console.warn(e); }
  membros.forEach(m => { ajustarEnvio(m); avisarQualidade(m); });
}
async function pararTransmissao() {
  if (!meu.stream) return;
  const v = meu.video; meu = { stream: null };
  v.stop(); if (mesa) { soltarEntrada(); mesa.ctx.close(); mesa = null; }
  membros.forEach(m => { m.enviando?.close(); m.enviando = null; if (m.conn.open) m.conn.send({ t: 'parou' }); });
  if (eu && focoId === eu.id) focoId = null;
  if (eu) desenharPalco();
  await canja.pararTela();
}

/* ---------- Ajustes durante a transmissão ---------- */
function desenharOpcoes() {
  $('opcoes').replaceChildren(...QUALIDADES.map(([q, nome, mb]) => {
    const b = document.createElement('button'); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', q === meu.qualidade);
    const s = document.createElement('small'); s.textContent = mb.toLocaleString('pt-BR') + ' Mb/s'; s.title = 'Internet de envio usada por amigo';
    b.append(nome, s); b.onclick = () => mudarQualidade(q); return b;
  }));
}
let relogio = null;
function mostrarAjustes(sim) {
  $('ajustes').hidden = !sim; $('abrirAjustes').setAttribute('aria-expanded', sim);
  clearInterval(relogio); relogio = null;
  if (sim) { desenharOpcoes(); verConsumo(); relogio = setInterval(verConsumo, 2000); }
}
async function verConsumo() {
  const linhas = [], v = meu.video?.getSettings();
  if (v?.width) linhas.push(['Imagem', v.width + ' × ' + v.height]);
  const m = [...membros.values()].find(envioDeVideo);
  if (m) {
    const st = await m.enviando.peerConnection.getStats();
    const o = [...st.values()].find(x => x.type === 'outbound-rtp' && x.kind === 'video');
    if (o) {
      linhas.push(['Quadros por segundo', Math.round(o.framesPerSecond || 0)]);
      if (o.encoderImplementation) linhas.push(['Vídeo feito por', o.powerEfficientEncoder ? 'placa de vídeo' : 'processador']);
    }
  }
  const c = await canja.consumo?.();
  if (c) linhas.push(['Memória do app', Math.round(c.ram) + ' MB'], ['Processador', c.cpu.toFixed(1).replace('.', ',') + '%']);
  $('consumo').replaceChildren(...linhas.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
}
$('abrirAjustes').onclick = () => mostrarAjustes($('ajustes').hidden);
document.addEventListener('mousedown', e => { if (!$('ajustes').hidden && !e.target.closest('#ajustes,#abrirAjustes')) mostrarAjustes(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('ajustes').hidden) { mostrarAjustes(false); $('abrirAjustes').focus(); } });
$('somVivo').onchange = () => { if (mesa) mesa.ganho.gain.value = $('somVivo').checked ? 1 : 0; };

/* ---------- Palco ---------- */
let meuBloco = null;
function criarBloco(id, proprio) {
  const b = document.createElement('div');
  b.className = 'bloco' + (proprio ? ' proprio' : '');
  b.innerHTML = `<span class="avatar"></span><video autoplay playsinline hidden></video>
    <div class="placa"><span></span><b>ao vivo</b></div>
    <div class="acoes"><select class="resolucao" title="Resolução só para você" aria-label="Resolução só para você"></select><button class="icone volume mudo" title="Silenciar" aria-label="Silenciar"><svg><use href="#i-som"/></svg></button>
    <input class="volume" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volume">
    <button class="icone cheia" title="Tela cheia" aria-label="Tela cheia"><svg><use href="#i-cheia"/></svg></button></div>`;
  const v = b.querySelector('video'), use = b.querySelector('.mudo use');
  v.muted = proprio;
  const icone = () => use.setAttribute('href', v.muted || !v.volume ? '#i-mudo' : '#i-som');
  b.querySelector('.mudo').onclick = e => { e.stopPropagation(); v.muted = !v.muted; icone(); };
  const res = b.querySelector('.resolucao'); res.onclick = res.ondblclick = e => e.stopPropagation();
  res.onchange = () => { const m = membros.get(id); if (m?.conn.open) { m.minhaAltura = +res.value; m.conn.send({ t: 'quero', altura: m.minhaAltura }); } };
  const vol = b.querySelector('input'); vol.onclick = e => e.stopPropagation();
  vol.oninput = () => { v.volume = +vol.value; v.muted = false; icone(); };
  const cheia = () => document.fullscreenElement ? document.exitFullscreen() : b.requestFullscreen();
  b.querySelector('.cheia').onclick = e => { e.stopPropagation(); cheia(); };
  b.ondblclick = () => { if (b.classList.contains('aovivo')) cheia(); };
  b.onclick = () => { if (b.classList.contains('aovivo') && focoId !== id) { focoId = id; desenharPalco(); } };
  return b;
}
function atualizarBloco(b, id, nome, stream, foto) {
  pintar(b.querySelector('.avatar'), id, nome, foto);
  b.querySelector('.placa span').textContent = nome;
  const v = b.querySelector('video');
  if (v.srcObject !== stream) v.srcObject = stream;
  v.hidden = !stream; b.querySelector('.avatar').hidden = !!stream;
  b.classList.toggle('aovivo', !!stream);
}
function desenharPalco() {
  if (!eu || !codigo) return;
  desenharPessoas();
  const palco = $('palco');
  if (!meuBloco || meuBloco.dataset.id !== eu.id) { meuBloco?.remove(); meuBloco = criarBloco(eu.id, true); meuBloco.dataset.id = eu.id; }
  atualizarBloco(meuBloco, eu.id, eu.nome + ' (você)', meu.stream, eu.foto);
  if (!meuBloco.isConnected) palco.prepend(meuBloco);
  for (const m of membros.values()) {
    m.bloco ??= criarBloco(m.id, false);
    atualizarBloco(m.bloco, m.id, m.conn.open ? m.nome || 'Amigo' : 'Conectando...', m.stream || null, m.foto);
    if (!m.bloco.isConnected) palco.append(m.bloco);
    // Opcoes ate o limite de quem esta transmitindo
    const sel = m.bloco.querySelector('.resolucao'), lim = m.limite || 1080;
    if (sel.dataset.lim !== String(lim)) {
      sel.dataset.lim = lim;
      sel.replaceChildren(new Option(`Máxima (${lim}p)`, 0), ...[1440, 1080, 720, 480, 360].filter(a => a < lim).map(a => new Option(a + 'p', a)));
      if (m.minhaAltura >= lim) m.minhaAltura = 0;
      sel.value = m.minhaAltura || 0;
    }
  }
  const vivos = [eu.id, ...membros.keys()].filter(i => i === eu.id ? meu.stream : membros.get(i).stream);
  if (!vivos.includes(focoId)) focoId = vivos[0] || null;
  const vistos = new Set([meuBloco, ...[...membros.values()].map(m => m.bloco)]);
  [...palco.children].forEach(b => { if (!vistos.has(b)) b.remove(); });
  meuBloco.classList.toggle('grande', focoId === eu.id);
  membros.forEach(m => m.bloco.classList.toggle('grande', focoId === m.id));
  palco.classList.toggle('foco', !!focoId); palco.classList.toggle('so', membros.size === 0);
  palco.style.setProperty('--col', Math.ceil(Math.sqrt(vistos.size)));
  $('trocarTela').hidden = $('abrirAjustes').hidden = !meu.stream;
  if (!meu.stream && !$('ajustes').hidden) mostrarAjustes(false);
  const t = $('transmitir');
  t.classList.toggle('principal', !meu.stream); t.classList.toggle('perigo', !!meu.stream);
  t.querySelector('span').textContent = meu.stream ? 'Parar' : 'Transmitir';
  t.querySelector('use').setAttribute('href', meu.stream ? '#i-parar' : '#i-tela');
}

/* ---------- Escolher o que mostrar ---------- */
let fontes = [], tipo = 'janela', escolhida = null;
function desenharFontes() {
  const lista = fontes.filter(f => f.tipo === tipo);
  $('fontes').replaceChildren(...lista.map(f => {
    const b = document.createElement('button');
    b.className = 'fonte'; b.setAttribute('aria-pressed', escolhida === f); b.title = f.nome;
    const mini = document.createElement('span'); mini.className = 'mini'; if (f.mini) mini.style.backgroundImage = `url(${f.mini})`;
    const r = document.createElement('span'); r.className = 'rotulo';
    if (f.icone) { const i = new Image(); i.src = f.icone; r.append(i); }
    const n = document.createElement('span'); n.textContent = f.nome; r.append(n); b.append(mini, r);
    b.onclick = () => {
      escolhida = f; $('comecar').disabled = false;
      $('fontes').querySelectorAll('.fonte').forEach(x => x.setAttribute('aria-pressed', x === b));
    };
    return b;
  }));
  if (!lista.length) { const p = document.createElement('p'); p.textContent = 'Nenhuma janela aberta. Abra o que você quer mostrar e tente de novo.'; $('fontes').append(p); }
}
function trocarTipo(novo) {
  tipo = novo; escolhida = null; $('comecar').disabled = true;
  document.querySelectorAll('.abas button').forEach(b => b.setAttribute('aria-selected', b.dataset.tipo === tipo));
  $('textoSom').textContent = tipo === 'janela' ? 'Som só desta janela' : 'Som do computador';
}
document.querySelectorAll('.abas button').forEach(b => b.onclick = () => { trocarTipo(b.dataset.tipo); if (fontes.length) desenharFontes(); });
async function abrirEscolha() {
  mostrarAjustes(false);
  if (canja.web) return comecar(null, qualidade, true);
  fontes = []; trocarTipo(meu.fonte?.tipo || 'janela');
  $('tituloTela').textContent = meu.stream ? 'Trocar para qual tela?' : 'O que você quer mostrar?';
  $('comecar').textContent = meu.stream ? 'Trocar' : 'Começar a transmitir';
  $('qualidade').value = qualidade;
  $('fontes').innerHTML = '<div class="esqueleto"></div>'.repeat(6);
  $('dlgTela').showModal();
  fontes = await canja.fontes(); desenharFontes();
}
$('transmitir').onclick = () => meu.stream ? pararTransmissao() : abrirEscolha();
$('trocarTela').onclick = abrirEscolha;
$('qualidade').append(...QUALIDADES.map(([q, nome]) => new Option(nome, q)));
$('qualidade').onchange = () => { qualidade = $('qualidade').value; localStorage.setItem('qualidade2', qualidade); };
$('comecar').onclick = async () => {
  const f = escolhida; if (!f) return;
  $('comecar').disabled = true; $('dlgTela').close();
  await comecar(f, qualidade, $('comSom').checked);
};

/* ---------- Convites ---------- */
const SITE_PADRAO = 'https://popgula.github.io/tela-canja/';
const link = () => (canja.site || SITE_PADRAO) + '#entrar/' + codigo;
let oculto = localStorage.getItem('codigoOculto') === '1';
$('olho').onclick = () => { oculto = !oculto; localStorage.setItem('codigoOculto', oculto ? '1' : '0'); mostrarCodigo(); };
function mostrarCodigo() {
  const t = !codigo ? '' : oculto ? '••••-••••-••••' : codigo;
  $('textoCodigo').textContent = $('meuCodigo').textContent = t;
  $('olho').querySelector('use').setAttribute('href', oculto ? '#i-olho-fechado' : '#i-olho');
  $('olho').title = oculto ? 'Mostrar código' : 'Esconder código'; $('olho').setAttribute('aria-label', $('olho').title);
  $('codigo').disabled = $('convidar').disabled = !codigo;
  $('meuLink').textContent = codigo ? (oculto ? link().replace(codigo, '••••-••••-••••') : link()) : '';
}
let ultimoColado = null;
async function copiar(texto, botao) {
  ultimoColado = codigo; await canja.copiar(texto);
  if (!botao) return avisar('Código copiado.');
  const antes = botao.textContent; if (antes === 'Copiado') return;
  botao.textContent = 'Copiado'; setTimeout(() => { botao.textContent = antes; }, 1600);
}
$('codigo').onclick = () => copiar(codigo);
$('copiarCodigo').onclick = () => copiar(codigo, $('copiarCodigo'));
$('copiar').onclick = () => copiar(link(), $('copiar'));
$('convidar').onclick = () => { mostrarCodigo(); $('dlgConvite').showModal(); };
$('formEntrar').onsubmit = e => {
  e.preventDefault();
  const c = lerConvite($('linkRecebido').value);
  if (!c) return erroInicio('Isso não parece um código. Ele tem 12 letras, como kasj-qwen-asdf.');
  entrarNaSala(c);
};
// Convite aberto por link: para na pagina inicial, com o codigo pronto, e a pessoa decide entrar
function convidado(c) {
  document.querySelector('.cartao').classList.toggle('convidado', !!c);
  document.querySelector('[for=linkRecebido]').textContent = c ? 'Você foi convidado para esta sala' : 'Já tem um código?';
  $('abrirApp').hidden = !c || !canja.site;
  if (c) { $('linkRecebido').value = c; $('abrirApp').href = 'telacanja://entrar/' + c; $('erroEntrar').textContent = ''; (eu?.nome ? $('botaoEntrar') : $('nome')).focus(); }
}
function receberConvite(c) {
  if (!codigo) return convidado(c);
  if (c !== codigo) avisar('Você recebeu um convite para outra sala.', { nome: 'Trocar de sala', fazer: async () => { await sairDaSala(); entrarNaSala(c); } });
}
canja.aoConvidar(receberConvite);
async function verColado() {
  if (!eu || codigo || $('linkRecebido').value) return;
  const c = await canja.conviteColado();
  if (!c || c === ultimoColado) return;
  ultimoColado = c; convidado(c);
  document.querySelector('[for=linkRecebido]').textContent = 'Você copiou este código';
}
window.addEventListener('focus', verColado);
async function verVersao() {
  const v = await canja.versaoNova?.();
  if (!v) return;
  const a = $('baixarApp'); a.querySelector('span').textContent = 'Baixar a versão ' + v; a.hidden = false;
  a.onclick = e => { e.preventDefault(); canja.baixarVersao(); };
}

(async () => {
  const c = await canja.config();
  if (c.servidor) { const u = new URL(c.servidor); servidor = { host: u.hostname, port: +u.port, path: '/', secure: false, config: { iceServers: [] } }; }
  if (canja.web) $('baixarApp').hidden = false; else verVersao();
  const perfil = await canja.lerPerfil();
  iniciar(perfil); if (!eu.nome) $('nome').focus();
  if (c.convite) receberConvite(c.convite); else verColado();
})();
