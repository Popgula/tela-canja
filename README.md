# Tela Canja

Transmissão de tela ao vivo entre amigos, com som. Funciona instalado no Windows ou direto no navegador, e as duas versões conversam entre si.

- `index.html`: versão de navegador, publicada pelo GitHub Pages (gerada por `web.py`)
- `app/`: código do aplicativo (Electron)
- `native/janela-audio.cpp`: captura só o som da janela escolhida, no Windows 10 2004 ou mais novo
- `instalador.nsi` e `empacotar.sh`: geram o instalador do Windows. A cada versão nova, o GitHub Actions publica o instalador em Releases

## Como usar

[Baixe para Windows](https://github.com/Popgula/tela-canja/releases/latest/download/Instalar-Tela-Canja.exe) ou [abra no navegador](https://popgula.github.io/tela-canja/). Escreva seu nome, crie uma sala e mande o link. A sala fecha quando a última pessoa sai.

A conexão entre as pessoas é direta (WebRTC). O servidor público do PeerJS é usado apenas para uma encontrar a outra.
