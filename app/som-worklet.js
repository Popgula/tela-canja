// Fila curta de som: absorve pequenos atrasos sem deixar o som ficar para tras do video
class FilaDeSom extends AudioWorkletProcessor {
  constructor() {
    super();
    this.n = 48000; this.l = new Float32Array(this.n); this.r = new Float32Array(this.n);
    this.ler = 0; this.qtd = 0; this.tocando = false;
    this.port.onmessage = e => {
      const s = e.data;
      for (let i = 0; i < s.length; i += 2) {
        const p = (this.ler + this.qtd) % this.n;
        this.l[p] = s[i] / 32768; this.r[p] = s[i + 1] / 32768;
        if (this.qtd < this.n) this.qtd++; else this.ler = (this.ler + 1) % this.n;
      }
      if (this.qtd > 14400) { const cortar = this.qtd - 3840; this.ler = (this.ler + cortar) % this.n; this.qtd -= cortar; }
    };
  }
  process(_i, saidas) {
    const [l, r] = saidas[0];
    if (!this.tocando && this.qtd >= 2400) this.tocando = true;
    if (this.tocando && this.qtd < l.length) this.tocando = false;
    if (this.tocando) {
      for (let i = 0; i < l.length; i++) { l[i] = this.l[this.ler]; r[i] = this.r[this.ler]; this.ler = (this.ler + 1) % this.n; }
      this.qtd -= l.length;
    }
    return true;
  }
}
registerProcessor('fila-de-som', FilaDeSom);
