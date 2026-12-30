const { contextBridge, ipcRenderer } = require('electron');
const chamar = canal => (...a) => ipcRenderer.invoke(canal, ...a);
const ouvir = canal => fn => { ipcRenderer.on(canal, (_e, v) => fn(v)); };
contextBridge.exposeInMainWorld('canja', {
lerPerfil: chamar('perfil:ler'), salvarPerfil: chamar('perfil:salvar'),
  versaoNova: chamar('versao:nova'), baixarVersao: chamar('versao:baixar'), consumo: chamar('consumo'),
  config: chamar('config'), copiar: chamar('convite:copiar'), conviteColado: chamar('convite:colado'),
  fontes: chamar('fontes'), escolherFonte: chamar('fonte:escolher'), protegerFonte: chamar('fonte:proteger'),
  iniciarSom: chamar('som:iniciar'), pararTela: chamar('tela:parar'), pararSom: chamar('som:parar'),
  aoConvidar: ouvir('convite'), aoReceberSom: ouvir('som:dados'), aoFimDoSom: ouvir('som:fim')
});
