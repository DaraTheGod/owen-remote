// Owen's voice on the phone: sentences come in pieces (mp3), are put back together and played in order.
// iPhone only plays sound after a tap, so `unlock()` is called in the first tap.

type Piece = { vid: string; n: number; of: number; part: number; parts: number; mp3: string };

export class Voice {
  private ctx?: AudioContext;
  private parts = new Map<string, string[]>();     // "vid:n" -> pieces
  private ready = new Map<string, AudioBuffer>();  // "vid:n" -> sound
  private vid = "";
  private next = 0;
  private playing?: AudioBufferSourceNode;
  onSpeaking: (on: boolean) => void = () => {};

  unlock(): void {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    const b = this.ctx.createBuffer(1, 1, 22050);         // a silent sound: iOS lets this page play from now on
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.connect(this.ctx.destination);
    s.start();
  }

  async add(p: Piece): Promise<void> {
    if (!this.ctx) return;
    if (p.vid !== this.vid) {
      this.stop();
      this.vid = p.vid;
      this.next = 0;
    }
    const k = `${p.vid}:${p.n}`;
    const list = this.parts.get(k) ?? new Array<string>(p.parts);
    list[p.part] = p.mp3;
    this.parts.set(k, list);
    if (list.filter((x) => x !== undefined).length < p.parts) return;
    this.parts.delete(k);
    const bytes = list.map((b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
    const all = new Uint8Array(bytes.reduce((a, b) => a + b.length, 0));
    let at = 0;
    for (const b of bytes) {
      all.set(b, at);
      at += b.length;
    }
    try {
      this.ready.set(k, await this.ctx.decodeAudioData(all.buffer));
    } catch {
      return;
    }
    if (!this.playing) this.play();
  }

  private play(): void {
    const k = `${this.vid}:${this.next}`;
    const buf = this.ready.get(k);
    if (!buf || !this.ctx) {
      this.onSpeaking(false);
      return;
    }
    this.ready.delete(k);
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.connect(this.ctx.destination);
    s.onended = () => {
      if (this.playing !== s) return;
      this.playing = undefined;
      this.next += 1;
      this.play();
    };
    this.playing = s;
    this.onSpeaking(true);
    s.start();
  }

  stop(): void {
    const s = this.playing;
    this.playing = undefined;
    try {
      s?.stop();
    } catch {}
    this.ready.clear();
    this.parts.clear();
    this.onSpeaking(false);
  }
}
