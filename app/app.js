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
// Aceita link, codigo da sala (com ou sem tracos, maiusculo ou nao) ou codigo antigo de pessoa
const CODIGO = /^[a-z]{4}-[a-z]{4}-[a-z]{4}$/;
function lerConvite(t) {
  t = String(t || '').trim().toLowerCase();
  const m = /(?:telacanja:\/\/|#)entrar\/([a-z]{4}-[a-z]{4}-[a-z]{4}|[a-z0-9]{12})/.exec(t);
  if (m) return m[1];
  const l = t.replace(/[\s-]/g, '');
  if (/^[a-z]{12}$/.test(l)) return l.match(/.{4}/g).join('-');
  return /^[a-z0-9]{12}$/.test(l) ? l : null;
}
document.querySelectorAll('[data-fechar]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d => d.addEventListener('mousedown', e => { if (e.target === d) d.close(); }));

/* ---------- Conta ---------- */
let criando = true;
function modoAcesso(criar) {
  criando = criar;
  $('tituloAcesso').textContent = criar ? 'Crie sua conta' : 'Entre na sua conta';
  $('textoAcesso').textContent = criar ? 'Só nome e senha. A conta fica neste computador, então anote a senha.' : 'Use o nome e a senha que você criou neste computador.';
  $('botaoAcesso').textContent = criar ? 'Criar conta' : 'Entrar';
  $('trocarAcesso').textContent = criar ? 'Já tenho conta' : 'Criar uma conta nova';
  $('erroAcesso').textContent = '';
}
$('trocarAcesso').onclick = () => { modoAcesso(!criando); $('nome').focus(); };
$('formAcesso').onsubmit = async e => {
  e.preventDefault();
  $('botaoAcesso').disabled = true;
  const r = await canja[criando ? 'criarConta' : 'entrar']($('nome').value, $('senha').value);
  $('botaoAcesso').disabled = false;
  if (r.erro) { $('erroAcesso').textContent = r.erro; return; }
  $('formAcesso').reset(); iniciar(r.conta);
};
$('sairConta').onclick = async () => {
  await sairDaSala(false); await pararTransmissao(); fecharPorta();
  const p = peer; peer = null; if (p) p.destroy();
  await canja.sair(); eu = null;
  $('app').hidden = true; $('acesso').hidden = false; modoAcesso(false); $('nome').focus();
};
function iniciar(conta) {
  eu = conta;
  $('acesso').hidden = true; $('app').hidden = false;
  mostrarPerfil();
  desenharAmigos(); desenharPalco(); ligar();
}

/* ---------- Perfil ---------- */
let novaFoto = null;
function mostrarPerfil() { $('meuNome').textContent = eu.nome; pintar($('meuAvatar'), eu.id, eu.nome, eu.foto); }
function previa() { pintar($('previaFoto'), eu.id, $('novoNome').value || eu.nome, novaFoto); $('tirarFoto').hidden = !novaFoto; }
$('abrirPerfil').onclick = () => { novaFoto = eu.foto; $('novoNome').value = eu.nome; $('erroPerfil').textContent = ''; previa(); $('dlgPerfil').showModal(); };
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
  const r = await canja.salvarPerfil($('novoNome').value, novaFoto);
  if (r.erro) { $('erroPerfil').textContent = r.erro; return; }
  eu.nome = r.conta.nome; eu.foto = r.conta.foto;
  $('dlgPerfil').close(); mostrarPerfil(); desenharPalco();
  membros.forEach(m => { if (m.conn.open) mandarPerfil(m); });
};
const mandarPerfil = m => m.conn.send({ t: 'perfil', nome: eu.nome, foto: eu.foto || null });

/* ---------- Amigos ---------- */
function guardarAmigo(id, nome, foto) {
  const a = eu.amigos.find(x => x.id === id);
  if (foto === undefined) foto = a?.foto || null;
  if (a && a.nome === nome && (a.foto || null) === foto) return;
  if (a) { a.nome = nome; a.foto = foto; } else eu.amigos.push({ id, nome, foto });
  canja.salvarAmigos(eu.amigos);
}
function desenharAmigos() {
  $('amigos').replaceChildren(...eu.amigos.map(a => {
    const li = document.createElement('li');
    if (membros.get(a.id)?.conn?.open) li.className = 'junto';
    const ir = document.createElement('button'); ir.className = 'ir'; ir.title = 'Entrar na sala de ' + a.nome;
    const av = document.createElement('span'); av.className = 'avatar'; pintar(av, a.id, a.nome, a.foto);
    const n = document.createElement('span'); n.textContent = a.nome;
    ir.append(av, n); ir.onclick = () => entrarNaSala(a.id);
    const x = document.createElement('button'); x.className = 'icone tirar';
    x.title = 'Remover da lista'; x.setAttribute('aria-label', 'Remover ' + a.nome);
    x.innerHTML = '<svg><use href="#i-x"/></svg>';
    x.onclick = () => { eu.amigos = eu.amigos.filter(y => y.id !== a.id); canja.salvarAmigos(eu.amigos); desenharAmigos(); };
    li.append(ir, x); return li;
  }));
}

/* ---------- Ligação com o servidor de encontro ---------- */
const situacao = t => { $('situacao').textContent = t; };
function ligar() {
  situacao('Conectando...');
  const p = peer = new Peer(PREFIXO + eu.id, servidor || {});
  p.on('open', () => {
    if (p !== peer) return;
    situacao('Online');
    if (!codigo) novaSala(); else cuidarDaPorta();
    if (convitePendente) { const c = convitePendente; convitePendente = null; entrarNaSala(c); }
  });
  p.on('connection', conn => receber(conn));
  p.on('call', call => {
    const m = membros.get(call.peer.slice(PREFIXO.length));
    if (!m) return call.close();
    if (m.recebendo) m.recebendo.close();
    m.recebendo = call;
    call.on('stream', s => { if (m.recebendo === call && m.stream !== s) { m.stream = s; focoId = m.id; desenharPalco(); } });
    call.on('close', () => { if (m.recebendo === call) semImagem(m); });
    // stereo=1 pede o som em estereo e com boa qualidade para quem transmite
    call.answer(undefined, { sdpTransform: sdp => sdp.replace(/(a=fmtp:\d+ [^\r\n]*useinbandfec=1)/g, '$1;stereo=1;maxaveragebitrate=128000') });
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
      if (id.startsWith('sala-')) { if (procurando === id.slice(5)) { procurando = null; avisar('Não achei essa sala. Confira o código ou peça um novo.'); } return; }
      const m = membros.get(id);
      if (m && !m.conn?.open) { tirar(m); avisar((m.nome || 'Seu amigo') + ' não está com o Tela Canja aberto agora.'); }
      return;
    }
    if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      situacao(e.type === 'unavailable-id' ? 'Conta aberta em outro lugar?' : 'Sem conexão. Tentando de novo...');
      setTimeout(() => { if (p === peer) { p.destroy(); ligar(); } }, 4000);
    }
  });
}

/* ---------- Sala: cada pessoa se conecta a todas as outras ---------- */
// O codigo pertence a sala. Uma pessoa por vez cuida da "porta": quem digita o codigo
// fala com ela e recebe o contato para entrar. Se essa pessoa sai, outra assume o mesmo codigo.
let codigo = null, porta = null, procurando = null;
function novoCodigo() {
  const L = 'abcdefghjkmnpqrstuvwxyz'; let c = '';
  while (c.length < 12) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 253) c += L[n % 23]; }
  return c.match(/.{4}/g).join('-');
}
function usarCodigo(c) { codigo = c; mostrarCodigo(); }
function novaSala() { fecharPorta(); usarCodigo(novoCodigo()); cuidarDaPorta(); }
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
function entrarPeloCodigo(c) {
  if (c === codigo) return avisar(membros.size ? 'Você já está nessa sala.' : 'Esse é o código da sua própria sala. Mande para um amigo.');
  if (!peer?.open) { convitePendente = c; return avisar('Conectando. Você entra assim que ficar online.'); }
  if (procurando === c) return;
  procurando = c; avisar('Procurando a sala...');
  const conn = peer.connect(PREFIXO + 'sala-' + c, { serialization: 'json', reliable: true });
  conn.on('open', () => insistir(() => procurando === c && conn.open, () => conn.send({ t: 'quem' })));
  conn.on('data', d => {
    if (procurando !== c) return;
    procurando = null; conn.close();
    if (/^[a-z0-9]{12}$/.test(d?.id)) entrarNaSala(d.id);
  });
  setTimeout(() => { if (procurando === c) { procurando = null; conn.close(); avisar('Não consegui conectar com a sala. A rede de um de vocês pode estar bloqueando.'); } }, 20000);
}

function entrarNaSala(id) {
  if (CODIGO.test(id)) return entrarPeloCodigo(id);
  if (!id || id === eu.id) return avisar('Esse é o seu próprio convite. Mande para um amigo.');
  if (membros.has(id)) return avisar('Vocês já estão na mesma sala.');
  if (!peer?.open) { convitePendente = id; return avisar('Conectando. Você entra assim que ficar online.'); }
  sairDaSala(false); fecharPorta(); usarCodigo(null);
  conectar(id, eu.amigos.find(a => a.id === id)?.nome || null, true);
}
function conectar(id, nome, principal) {
  const conn = peer.connect(PREFIXO + id, { serialization: 'json', reliable: true, metadata: { nome: eu.nome } });
  if (!conn) return;
  const m = { id, nome, conn }; membros.set(id, m);
  preparar(m, conn, principal);
  setTimeout(() => {
    if (membros.get(id) === m && !conn.open) { tirar(m); avisar('Não consegui conectar com ' + (m.nome || 'seu amigo') + '. A rede de um de vocês pode estar bloqueando.'); }
  }, 20000);
  desenharPalco();
}
function receber(conn) {
  const id = conn.peer.slice(PREFIXO.length);
  if (!conn.peer.startsWith(PREFIXO) || !eu) return conn.close();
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
    if (!principal && !codigo) novaSala();
    insistir(() => vale() && conn.open && !m.ouviu, () => conn.send({ t: 'oi', nome: eu.nome, codigo, porta: !!porta?.open, sala: [...membros.values()].filter(x => x !== m && x.conn.open).map(x => x.id) }));
    if (meu.stream) enviarPara(m);
    desenharPalco(); desenharAmigos();
  });
  conn.on('data', d => {
    if (!vale() || !d) return;
    if (d.t === 'ouvi') { if (!m.ouviu) { m.ouviu = true; mandarPerfil(m); } }
    else if (d.t === 'oi') {
      conn.send({ t: 'ouvi' });
      if (m.disseOi) return;
      m.disseOi = true;
      m.nome = String(d.nome || 'Amigo').slice(0, 24);
      guardarAmigo(m.id, m.nome);
      m.porta = !!d.porta;
      if (principal && !codigo) { if (CODIGO.test(d.codigo)) usarCodigo(d.codigo); else novaSala(); }
      avisar(principal ? 'Você entrou na sala de ' + m.nome + '.' : m.nome + ' entrou na sala.');
      if (principal && Array.isArray(d.sala)) d.sala.filter(i => /^[a-z0-9]{12}$/.test(i) && i !== eu.id && !membros.has(i)).forEach(i => conectar(i, null, false));
      desenharPalco(); desenharAmigos();
    } else if (d.t === 'porta') { m.porta = !!d.aberta;
    } else if (d.t === 'perfil') {
      m.nome = String(d.nome || 'Amigo').slice(0, 24); m.foto = fotoValida(d.foto);
      guardarAmigo(m.id, m.nome, m.foto); desenharPalco(); desenharAmigos();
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
    desenharPalco(); if (eu) desenharAmigos();
    // Sem codigo e sem ninguem: a entrada em outra sala nao deu certo. Volta para uma sala propria
    if (eu && !codigo && !membros.size) novaSala(); else cuidarDaPorta();
  }
}
async function sairDaSala(abrirOutra = true) {
  const todos = [...membros.values()];
  todos.forEach(m => { if (m.conn.open) m.conn.send({ t: 'tchau' }); membros.delete(m.id); });
  if (abrirOutra && todos.length) novaSala();
  desenharPalco(); if (eu) desenharAmigos();
  await new Promise(r => setTimeout(r, todos.length ? 150 : 0));
  todos.forEach(m => tirar(m, true));
  desenharPalco();
}
$('sairSala').onclick = () => sairDaSala();
window.addEventListener('beforeunload', () => membros.forEach(m => { if (m.conn.open) m.conn.send({ t: 'tchau' }); }));

/* ---------- Transmissão ---------- */
const QUALIDADES = [
  ['720-30', '720p, 30 quadros', 2.5], ['720-60', '720p, 60 quadros', 4], ['1080-30', '1080p, 30 quadros', 5],
  ['1080-60', '1080p, 60 quadros', 8], ['1440-60', '1440p, 60 quadros', 14]
];
const mbps = q => QUALIDADES.find(x => x[0] === q)[2];
let qualidade = localStorage.getItem('qualidade');
if (!QUALIDADES.some(x => x[0] === qualidade)) qualidade = '720-60';
const limites = q => { const [a, f] = q.split('-').map(Number); return { width: { max: Math.round(a * 16 / 9) }, height: { max: a }, frameRate: { ideal: f, max: f } }; };

function enviarPara(m) {
  m.enviando?.close();
  const call = m.enviando = peer.call(PREFIXO + m.id, meu.stream);
  if (!call) return;
  const pc = call.peerConnection;
  // H.264 primeiro: as placas de video costumam codificar sozinhas, aliviando o processador
  for (const t of pc.getTransceivers()) {
    if (t.sender.track?.kind !== 'video') continue;
    const cs = RTCRtpReceiver.getCapabilities('video').codecs;
    const h = cs.filter(c => /h264/i.test(c.mimeType));
    try { t.setCodecPreferences([...h, ...cs.filter(c => !h.includes(c))]); } catch {}
  }
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'connected') ajustarEnvio(m); });
}
const envioDeVideo = m => m.enviando?.peerConnection?.getSenders().find(x => x.track?.kind === 'video');
function ajustarEnvio(m) {
  const s = envioDeVideo(m); if (!s || !meu.stream) return;
  const p = s.getParameters(); if (!p.encodings?.length) return;
  p.encodings[0].maxBitrate = mbps(meu.qualidade) * 1e6;
  p.encodings[0].maxFramerate = +meu.qualidade.split('-')[1];
  p.degradationPreference = 'maintain-framerate';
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
    antigo.stop();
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
  qualidade = q; localStorage.setItem('qualidade', q);
  if (!meu.stream) return;
  meu.qualidade = q; desenharOpcoes();
  try { await meu.video.applyConstraints(limites(q)); } catch (e) { console.warn(e); }
  membros.forEach(ajustarEnvio);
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
    <div class="acoes"><button class="icone volume mudo" title="Silenciar" aria-label="Silenciar"><svg><use href="#i-som"/></svg></button>
    <input class="volume" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volume">
    <button class="icone cheia" title="Tela cheia" aria-label="Tela cheia"><svg><use href="#i-cheia"/></svg></button></div>`;
  const v = b.querySelector('video'), use = b.querySelector('.mudo use');
  v.muted = proprio;
  const icone = () => use.setAttribute('href', v.muted || !v.volume ? '#i-mudo' : '#i-som');
  b.querySelector('.mudo').onclick = e => { e.stopPropagation(); v.muted = !v.muted; icone(); };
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
  if (!eu) return;
  const palco = $('palco');
  if (!meuBloco || meuBloco.dataset.id !== eu.id) { meuBloco?.remove(); meuBloco = criarBloco(eu.id, true); meuBloco.dataset.id = eu.id; }
  atualizarBloco(meuBloco, eu.id, eu.nome + ' (você)', meu.stream, eu.foto);
  if (!meuBloco.isConnected) palco.prepend(meuBloco);
  for (const m of membros.values()) {
    m.bloco ??= criarBloco(m.id, false);
    atualizarBloco(m.bloco, m.id, m.conn.open ? m.nome || 'Amigo' : 'Conectando...', m.stream || null, m.foto);
    if (!m.bloco.isConnected) palco.append(m.bloco);
  }
  const vivos = [eu.id, ...membros.keys()].filter(i => i === eu.id ? meu.stream : membros.get(i).stream);
  if (!vivos.includes(focoId)) focoId = vivos[0] || null;
  const vistos = new Set([meuBloco, ...[...membros.values()].map(m => m.bloco)]);
  [...palco.children].forEach(b => { if (!vistos.has(b)) b.remove(); });
  meuBloco.classList.toggle('grande', focoId === eu.id);
  membros.forEach(m => m.bloco.classList.toggle('grande', focoId === m.id));
  palco.classList.toggle('foco', !!focoId); palco.classList.toggle('so', membros.size === 0);
  palco.style.setProperty('--col', Math.ceil(Math.sqrt(vistos.size)));
  $('sairSala').hidden = membros.size === 0;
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
$('qualidade').onchange = () => { qualidade = $('qualidade').value; localStorage.setItem('qualidade', qualidade); };
$('comecar').onclick = async () => {
  const f = escolhida; if (!f) return;
  $('comecar').disabled = true; $('dlgTela').close();
  await comecar(f, qualidade, $('comSom').checked);
};

/* ---------- Convites ---------- */
const SITE_PADRAO = 'https://popgula.github.io/tela-canja/';
const site = () => canja.site || localStorage.getItem('site') || SITE_PADRAO;
const link = () => (site() ? site() + '#entrar/' : 'telacanja://entrar/') + codigo;
let oculto = localStorage.getItem('codigoOculto') === '1';
$('olho').onclick = () => { oculto = !oculto; localStorage.setItem('codigoOculto', oculto ? '1' : '0'); mostrarCodigo(); };
function mostrarCodigo() {
  const t = !codigo ? 'entrando...' : oculto ? '••••-••••-••••' : codigo;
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
$('convidar').onclick = () => { mostrarCodigo(); $('formSite').hidden = true; $('site').value = localStorage.getItem('site') || ''; $('erroSite').textContent = ''; $('dlgConvite').showModal(); };
$('formSite').onsubmit = e => {
  e.preventDefault(); $('erroSite').textContent = '';
  const t = $('site').value.trim();
  if (!t) localStorage.removeItem('site');
  else {
    let u; try { u = new URL(/^\w+:\/\//.test(t) ? t : 'https://' + t); } catch {}
    if (u?.protocol !== 'https:' || !u.hostname.includes('.')) { $('erroSite').textContent = 'Use o endereço completo do site, começando com https://'; return; }
    localStorage.setItem('site', u.origin + u.pathname);
  }
  mostrarCodigo(); avisar(t ? 'Pronto. Agora o link é clicável.' : 'Endereço removido.');
};
// No site, quem chega por um link escolhe entre o navegador e o app instalado
function receberConvite(id) {
  if (canja.site) {
    $('codigoRecebido').textContent = id; $('abrirApp').href = 'telacanja://entrar/' + id;
    $('ficarAqui').onclick = () => { $('dlgAbrir').close(); if (eu) entrarNaSala(id); else { convitePendente = id; $('nome').focus(); } };
    $('dlgAbrir').showModal();
  } else if (eu) entrarNaSala(id); else convitePendente = id;
}
$('abrirEntrar').onclick = () => { $('formEntrar').reset(); $('erroEntrar').textContent = ''; $('dlgEntrar').showModal(); };
$('formEntrar').onsubmit = e => {
  e.preventDefault();
  const id = lerConvite($('linkRecebido').value);
  if (!id) { $('erroEntrar').textContent = 'Isso não parece um código. Ele tem 12 letras, como kasj-qwen-asdf.'; return; }
  $('dlgEntrar').close(); entrarNaSala(id);
};
canja.aoConvidar(receberConvite);
async function verColado() {
  if (!eu) return;
  const id = await canja.conviteColado();
  if (!id || id === ultimoColado || id === eu.id || id === codigo || membros.has(id)) return;
  ultimoColado = id;
  avisar('Você copiou um convite.', { nome: 'Entrar na sala', fazer: () => entrarNaSala(id) });
}
window.addEventListener('focus', verColado);

(async () => {
  const c = await canja.config();
  if (c.servidor) { const u = new URL(c.servidor); servidor = { host: u.hostname, port: +u.port, path: '/', secure: false, config: { iceServers: [] } }; }
  if (c.convite) receberConvite(c.convite);
  const { conta, temConta } = await canja.contaAtual();
  if (conta) { iniciar(conta); verColado(); }
  else { modoAcesso(!temConta); $('acesso').hidden = false; $('nome').focus(); }
})();
