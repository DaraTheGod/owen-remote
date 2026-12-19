// The connection to Owen: Ably (the relay; its client for devices, which new Ably accounts require) + the pairing key. Everything sent is locked; anything that doesn't
// open with our key is ignored.
import { createClient, type PubSubClient, type RealtimeChannel } from "@ably/pubsub-device";

import { Box, type Msg } from "./box";
import { down, type Pair, up } from "./pair";

export type LinkState = "connecting" | "connected" | "disconnected";

export class Link {
  private client: PubSubClient;
  private upCh: RealtimeChannel;
  private downCh: RealtimeChannel;

  private constructor(
    private box: Box,
    pair: Pair,
    onMessage: (m: Msg) => void,
    onState: (s: LinkState) => void,
  ) {
    this.client = createClient({
      authCallback: async (_params, done) => {
        try {
          const r = await fetch("/api/token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: pair.id }),
          });
          const t = await r.json();
          if (!r.ok) throw new Error(t.error || `ticket refused (${r.status})`);
          done(null, t);
        } catch (e) {
          done(String(e), null);
        }
      },
      echoMessages: false,
      disconnectedRetryTimeout: 3000,
    });
    this.client.connection.on((change) => {
      const s = change.current;
      onState(s === "connected" ? "connected" : s === "connecting" ? "connecting" : "disconnected");
    });
    this.upCh = this.client.channels.get(up(pair));
    this.downCh = this.client.channels.get(down(pair));
    this.downCh.subscribe(async (m) => {
      if (typeof m.data !== "string") return;
      const msg = await this.box.unlock(m.data, "down");
      if (msg) onMessage(msg);
    });
  }

  static async open(pair: Pair, onMessage: (m: Msg) => void, onState: (s: LinkState) => void): Promise<Link> {
    return new Link(await Box.make(pair.key), pair, onMessage, onState);
  }

  async send(msg: Msg): Promise<void> {
    await this.upCh.publish("m", await this.box.lock(msg, "up"));
  }

  reconnect(): void {
    if (this.client.connection.state !== "connected") this.client.connection.connect();
  }

  close(): void {
    this.client.close();
  }
}
