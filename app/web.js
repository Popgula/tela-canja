'use strict';
// Versao de navegador: faz no proprio navegador o que o aplicativo instalado faz no Windows
if (!window.canja) {
  const CHAVE = 'tela-canja-contas';
  const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || { contas: [], atual: null }; } catch { return { contas: [], atual: null }; } };
  const gravar = d => localStorage.setItem(CHAVE, JSON.stringify(d));
  const chave = n => String(n).trim().toLocaleLowerCase('pt-BR');
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const publica = c => ({ id: c.id, nome: c.nome, foto: c.foto || null, amigos: c.amigos || [] });
  const LETRAS = 'abcdefghjkmnpqrstuvwxyz23456789';
  const novoId = () => { let s = ''; while (s.length < 12) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 248) s += LETRAS[n % 31]; } return s; };
  async function embaralhar(senha, sal) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 600000 }, k, 256));
  }
  const nomeRuim = n => (n.length < 2 || n.length > 24 ? 'O nome precisa ter de 2 a 24 letras.' : null);
  const temSite = /^https?:$/.test(location.protocol);
  const doEndereco = () => (/^#entrar\/([a-z]{4}-[a-z]{4}-[a-z]{4}|[a-z0-9]{12})$/i.exec(location.hash) || [])[1]?.toLowerCase() || null;
  const limparEndereco = () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); };
  window.canja = {
    web: true, site: temSite ? location.origin + location.pathname : null,
    contaAtual: async () => { const d = ler(), c = d.contas.find(x => x.id === d.atual); return { conta: c ? publica(c) : null, temConta: d.contas.length > 0 }; },
    criarConta: async (nome, senha) => {
      nome = nome.trim();
      const erro = nomeRuim(nome) || (senha.length < 4 ? 'A senha precisa ter pelo menos 4 caracteres.' : null)
        || (ler().contas.some(c => chave(c.nome) === chave(nome)) ? 'Já existe uma conta com esse nome neste navegador.' : null);
      if (erro) return { erro };
      const sal = hex(crypto.getRandomValues(new Uint8Array(16))), hash = await embaralhar(senha, sal);
      const d = ler(), c = { id: novoId(), nome, sal, hash, amigos: [] };
      d.contas.push(c); d.atual = c.id; gravar(d); return { conta: publica(c) };
    },
    entrar: async (nome, senha) => {
      const c = ler().contas.find(x => chave(x.nome) === chave(nome));
      if (!c) return { erro: 'Não achei essa conta neste navegador. Confira o nome ou crie uma conta.' };
      if (await embaralhar(senha, c.sal) !== c.hash) return { erro: 'Senha errada. Tente de novo.' };
      const d = ler(); d.atual = c.id; gravar(d); return { conta: publica(c) };
    },
    sair: async () => { const d = ler(); d.atual = null; gravar(d); },
    salvarAmigos: async amigos => { const d = ler(), c = d.contas.find(x => x.id === d.atual); if (c) { c.amigos = amigos; gravar(d); } },
    salvarPerfil: async (nome, foto) => {
      nome = nome.trim(); if (nomeRuim(nome)) return { erro: nomeRuim(nome) };
      const d = ler(), c = d.contas.find(x => x.id === d.atual);
      if (!c) return { erro: 'Entre na sua conta de novo.' };
      if (d.contas.some(x => x !== c && chave(x.nome) === chave(nome))) return { erro: 'Já existe uma conta com esse nome neste navegador.' };
      c.nome = nome; c.foto = foto || null; gravar(d); return { conta: publica(c) };
    },
    config: async () => { const convite = doEndereco(); limparEndereco(); return { convite, servidor: window.TC_SERVIDOR || null }; },
    copiar: texto => navigator.clipboard.writeText(texto),
    conviteColado: async () => null,
    // O proprio navegador mostra a escolha. windowAudio 'window' = numa janela, so o som dela
    capturar: video => navigator.mediaDevices.getDisplayMedia({
      video, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
      systemAudio: 'include', windowAudio: 'window', selfBrowserSurface: 'exclude', surfaceSwitching: 'include'
    }),
    pararTela: async () => {}, pararSom: async () => {},
    aoConvidar: fn => window.addEventListener('hashchange', () => { const id = doEndereco(); limparEndereco(); if (id) fn(id); }),
    aoReceberSom: () => {}, aoFimDoSom: () => {}
  };
}
