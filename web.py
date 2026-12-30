# Junta tudo em um unico arquivo HTML para o navegador
import base64,re
R=lambda p:open('app/'+p,encoding='utf-8').read(); B=lambda p:base64.b64encode(open('app/'+p,'rb').read()).decode()
h=R('index.html'); css=R('estilo.css').replace("url(vendor/figtree.woff2)","url(data:font/woff2;base64,"+B('vendor/figtree.woff2')+")")
h=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src blob: mediastream:; connect-src https://0.peerjs.com wss://0.peerjs.com http://127.0.0.1:* ws://127.0.0.1:*">\n<link rel="icon" href="icone.png">',h)
h=h.replace('<link rel="stylesheet" href="estilo.css">','<style>'+css+'</style>')
for p in ['vendor/peerjs.min.js','web.js','app.js']:
    js=re.sub(r'//# sourceMappingURL=.*','',R(p)); assert '</script' not in js
    h=h.replace(f'<script src="{p}"></script>','<script>'+js+'</script>')
h=h.replace('icone.png','data:image/png;base64,'+B('icone.png'))
assert 'src="vendor' not in h and 'src="app' not in h
open('saida/Tela Canja navegador.html','w',encoding='utf-8').write(h); print(len(h)//1024,'KB')
