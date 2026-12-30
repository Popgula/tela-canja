'use strict';
// Versao de navegador: faz no proprio navegador o que o aplicativo instalado faz no Windows
if (!window.canja) {
  const fotoOk = f => (typeof f === 'string' && f.startsWith('data:image/jpeg;base64,') ? f : null);
  const temSite = /^https?:$/.test(location.protocol);
  const doEndereco = () => (/^#entrar\/([a-z]{4}-[a-z]{4}-[a-z]{4})$/i.exec(location.hash) || [])[1]?.toLowerCase() || null;
  const limparEndereco = () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); };
  // O Chrome so separa o som por programa no Windows 11. No 10, "som da janela" viraria o som do
  // sistema inteiro, com o Discord junto: nesse caso a janela vai sem som
  let windows10 = false;
  navigator.userAgentData?.getHighEntropyValues?.(['platformVersion']).then(v => {
    windows10 = navigator.userAgentData.platform === 'Windows' && parseInt(v.platformVersion) < 13;
  }).catch(() => {});
  window.canja = {
    web: true, site: temSite ? location.origin + location.pathname : null,
    lerPerfil: async () => {
      try {
        const p = JSON.parse(localStorage.getItem('tela-canja-perfil')); if (p) return p;
        const d = JSON.parse(localStorage.getItem('tela-canja-contas')); if (!d) return null;
        const c = d.contas.find(x => x.id === d.atual) || d.contas[0]; localStorage.removeItem('tela-canja-contas');
        if (!c) return null;
        const novo = { nome: c.nome, foto: fotoOk(c.foto) }; localStorage.setItem('tela-canja-perfil', JSON.stringify(novo)); return novo;
      } catch { return null; }
    },
    salvarPerfil: async (nome, foto) => { try { localStorage.setItem('tela-canja-perfil', JSON.stringify({ nome, foto: foto || null })); } catch {} },
    config: async () => { const convite = doEndereco(); limparEndereco(); return { convite, servidor: window.TC_SERVIDOR || null }; },
    copiar: texto => navigator.clipboard.writeText(texto),
    conviteColado: async () => null,
    // O proprio navegador mostra a escolha. windowAudio 'window' = numa janela, so o som dela
    capturar: video => navigator.mediaDevices.getDisplayMedia({
      video, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(windows10 ? {} : { restrictOwnAudio: true }) },
      systemAudio: 'include', windowAudio: windows10 ? 'exclude' : 'window', selfBrowserSurface: 'exclude', surfaceSwitching: 'include'
    }),
    semSomDeJanela: video => windows10 && video.getSettings().displaySurface === 'window',
    pararTela: async () => {}, pararSom: async () => {},
    aoConvidar: fn => window.addEventListener('hashchange', () => { const id = doEndereco(); limparEndereco(); if (id) fn(id); }),
    aoReceberSom: () => {}, aoFimDoSom: () => {}
  };
}
