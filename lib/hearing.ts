// Live hearing on the phone: the mic goes straight to AssemblyAI with a short ticket from Owen (the key stays on
// the laptop). The words come back while the user talks. Sound recorded before the connection is open waits.

export type Ticket = { token: string; params: Record<string, string | number> };

type Opts = {
  onWords: (text: string) => void;       // everything heard so far
  onEnd: (text: string) => void;         // the user finished (or tapped): the whole request
  onBilled: (seconds: number) => void;   // for Owen's count of the AssemblyAI credit
  onError: (why: string) => void;
};

const URL_WS = "wss://streaming.assemblyai.com/v3/ws";
const NOTHING_SAID_MS = 9000;            // no words at all this long: stop listening

export class Hearing {
  private ctx?: AudioContext;
  private stream?: MediaStream;
  private node?: AudioWorkletNode;
  private ws?: WebSocket;
  private waiting: ArrayBuffer[] = [];
  private turns = new Map<number, string>();
  private final = new Set<number>();
  private ended = false;
  private quiet?: ReturnType<typeof setTimeout>;

  constructor(private opts: Opts) {}

  /** Start the mic at once (in the tap), connect when the ticket is here. */
  async start(ticket: Promise<Ticket>): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    this.ctx = new AudioContext();
    await this.ctx.audioWorklet.addModule("/pcm-worklet.js");
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, "pcm16");
    this.node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (this.ended) return;
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(e.data);
      else if (this.waiting.length < 200) this.waiting.push(e.data);
    };
    src.connect(this.node);
    this.quiet = setTimeout(() => this.text() || this.finish(), NOTHING_SAID_MS);
    let t: Ticket;
    try {
      t = await ticket;
    } catch (e) {
      this.stopMic();
      this.opts.onError(String(e instanceof Error ? e.message : e));
      return;
    }
    if (this.ended) return;
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(t.params).map(([k, v]) => [k, String(v)])), token: t.token });
    const ws = (this.ws = new WebSocket(`${URL_WS}?${q}`));
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      for (const b of this.waiting) ws.send(b);
      this.waiting = [];
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.type === "Turn") {
        const n = Number(m.turn_order || 0);
        this.turns.set(n, String(m.transcript || "").trim());
        if (m.end_of_turn && m.turn_is_formatted) this.final.add(n);
        this.opts.onWords(this.text());
        if (this.settled() && this.text()) this.finish();        // the user stopped talking
      } else if (m.type === "Termination") {
        if (typeof m.session_duration_seconds === "number") this.opts.onBilled(m.session_duration_seconds);
      } else if (m.type === "Error") {
        this.opts.onError(String(m.error || "live hearing error"));
      }
    };
    ws.onerror = () => {
      if (!this.ended) this.opts.onError("Couldn't reach live hearing.");
    };
  }

  private text(): string {
    return [...this.turns.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t).filter(Boolean).join(" ").trim();
  }

  private settled(): boolean {
    return [...this.turns.entries()].every(([n, t]) => !t || this.final.has(n));
  }

  /** Tapped again or finished talking: the last words, then the request. */
  async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.stopMic();
    const ws = this.ws;
    if (ws?.readyState === WebSocket.OPEN && !this.settled()) {
      ws.send(JSON.stringify({ type: "ForceEndpoint" }));
      const until = Date.now() + 2500;
      while (!this.settled() && Date.now() < until) await new Promise((r) => setTimeout(r, 80));
    }
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "Terminate" }));
      setTimeout(() => ws.close(), 3000);              // the bill (Termination) comes first
    }
    this.opts.onEnd(this.text());
  }

  cancel(): void {
    this.ended = true;
    this.stopMic();
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: "Terminate" }));
  }

  private stopMic(): void {
    clearTimeout(this.quiet);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.node?.disconnect();
    this.ctx?.close().catch(() => {});
  }
}
