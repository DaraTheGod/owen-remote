// The microphone as 16 kHz 16-bit sound, in 50 ms pieces (what AssemblyAI's live hearing wants).
class Pcm16 extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0;
    this.out = new Int16Array(800);
    this.n = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (; this.pos < ch.length; this.pos += this.ratio) {
      // the average of the samples this one stands for (a simple low-pass, so high sounds don't fold down)
      const a = Math.floor(this.pos);
      const b = Math.min(ch.length, Math.max(a + 1, Math.floor(this.pos + this.ratio)));
      let sum = 0;
      for (let i = a; i < b; i++) sum += ch[i];
      const s = Math.max(-1, Math.min(1, sum / (b - a)));
      this.out[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer, [this.out.buffer]);
        this.out = new Int16Array(800);
        this.n = 0;
      }
    }
    this.pos -= ch.length;
    return true;
  }
}

registerProcessor("pcm16", Pcm16);
