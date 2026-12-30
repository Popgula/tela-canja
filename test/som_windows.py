# Confere, num Windows de verdade, que o som da tela inteira leva os programas e deixa o Discord e o Tela Canja de fora
import subprocess, shutil, time, math, struct, sys, threading
for n in ('Discord', 'jogo', 'musica', 'canja'): shutil.copy('tom.exe', n + '.exe')
tocar = lambda n, f: subprocess.Popen([n + '.exe', str(f)])
discord, jogo, canja = tocar('Discord', 440), tocar('jogo', 900), tocar('canja', 660); time.sleep(2)
h = subprocess.Popen(['app/bin/janela-audio.exe', '--tudo-menos', str(canja.pid), 'discord'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
buf = bytearray(); log = []
threading.Thread(target=lambda: [buf.extend(x) for x in iter(lambda: h.stdout.read(1920), b'')], daemon=True).start()
threading.Thread(target=lambda: [log.append(x.decode().strip()) for x in h.stderr], daemon=True).start()
def ouvir(nome):
    a = bytes(buf[-192000:]); s = struct.unpack('<%dh' % (len(a) // 2), a)[::2]; r = {}
    for f in (440, 660, 900, 1300):
        k = 2 * math.pi * f / 48000; re = sum(v * math.cos(k * i) for i, v in enumerate(s)); im = sum(v * math.sin(k * i) for i, v in enumerate(s))
        r[f] = round(2 * math.hypot(re, im) / max(1, len(s)))
    print(nome, 'segundos', round(len(buf) / 192000, 2), 'niveis', r, 'fim', h.poll(), log, flush=True); return r
time.sleep(4); a = ouvir('inicio')
musica = tocar('musica', 1300); time.sleep(4); b = ouvir('programa aberto depois')
jogo.kill(); time.sleep(3); c = ouvir('jogo fechado')
h.stdin.close(); time.sleep(1); print('parou', h.poll())
for p in (discord, canja, musica): p.kill()
ok = a[900] > 1000 and b[1300] > 1000 and b[900] > 1000 and c[900] < 200 and c[1300] > 1000 and all(x[440] < 100 and x[660] < 100 for x in (a, b, c)) and h.poll() == 0
print('PASSOU' if ok else 'FALHOU'); sys.exit(not ok)
