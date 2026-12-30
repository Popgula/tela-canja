set -e
cd "$(dirname "$0")"; D="saida/Tela Canja"; rm -rf saida; mkdir -p "$D"
unzip -q baixado/e.zip -d "$D"; mv "$D/electron.exe" "$D/Tela Canja.exe"; rm -f "$D/resources/default_app.asar"
find "$D/locales" -type f ! -name 'pt-BR.pak' ! -name 'en-US.pak' -delete
mkdir -p saida/fonte "$D/resources/bin"; cp -r app saida/fonte/; rm -rf saida/fonte/app/bin
echo '{"name":"tela-canja","productName":"Tela Canja","version":"3.0.1","main":"app/main.js"}' > saida/fonte/package.json
npx asar pack saida/fonte "$D/resources/app.asar"; cp app/bin/janela-audio.exe "$D/resources/bin/"
node icone-exe.mjs "$D/Tela Canja.exe"
makensis -V2 -INPUTCHARSET UTF8 instalador.nsi
ls -la saida/*.exe; du -sh "$D"
python3 web.py
