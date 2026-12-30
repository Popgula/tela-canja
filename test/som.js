// som falso: 440 Hz, estereo, 10 ms por pacote
let n=0;process.stderr.write('OK\n');process.stdin.on('end',()=>process.exit()).resume();
let t0=Date.now(),env=0;setInterval(()=>{const alvo=Math.floor((Date.now()-t0)/10);while(env<alvo){const b=Buffer.alloc(1920);for(let i=0;i<480;i++){const v=Math.sin(2*Math.PI*440*n++/48000)*12000|0;b.writeInt16LE(v,i*4);b.writeInt16LE(v,i*4+2)}process.stdout.write(b);env++}},10);
