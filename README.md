# Tela Canja

Transmissão de tela ao vivo entre amigos, com som. Funciona instalado no Windows ou direto no navegador, e as duas versões conversam entre si.

- `index.html`: versão de navegador, publicada pelo GitHub Pages (gerada por `web.py`)
- `app/`: código do aplicativo (Electron)
- `native/janela-audio.cpp`: captura só o som da janela escolhida, no Windows 10 2004 ou mais novo
- `instalador.nsi` e `empacotar.sh`: geram o instalador do Windows

## Como usar

Abra o site ou instale o app, crie uma conta com nome e senha e mande o código da sala (`kasj-qwen-asdf`) para um amigo. A conta fica guardada só naquele computador ou navegador.

A conexão entre as pessoas é direta (WebRTC). O servidor público do PeerJS é usado apenas para uma encontrar a outra.
