"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Msg } from "@/lib/box";
import { Hearing, type Ticket } from "@/lib/hearing";
import { Link, type LinkState } from "@/lib/link";
import { forgetPair, type Pair, readPair } from "@/lib/pair";
import { Voice } from "@/lib/voice";

type Phase = "idle" | "listening" | "thinking" | "speaking" | "confirm";
type Line = { id: number; who: "you" | "owen" | "note"; text: string };
type Ask = { id: string; text: string };

const LABEL: Record<Phase, string> = {
  idle: "Tap to talk",
  listening: "Listening… tap when done",
  thinking: "Working on it…",
  speaking: "Tap to stop talking",
  confirm: "Confirm or cancel",
};

let lineId = 0;

export default function OwenApp() {
  const [pair, setPair] = useState<Pair | null | undefined>(undefined);
  const [net, setNet] = useState<LinkState>("connecting");
  const [laptop, setLaptop] = useState<"unknown" | "online" | "offline">("unknown");
  const [phase, setPhase] = useState<Phase>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [words, setWords] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [hear, setHear] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");

  const link = useRef<Link | null>(null);
  const voice = useRef<Voice | null>(null);
  const hearing = useRef<Hearing | null>(null);
  const ticket = useRef<((t: Ticket) => void) | null>(null);
  const ticketFail = useRef<((e: Error) => void) | null>(null);
  const answered = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const working = useRef(false);
  const hearRef = useRef(false);
  const list = useRef<HTMLDivElement>(null);

  const add = useCallback((who: Line["who"], text: string) => {
    if (text) setLines((l) => [...l.slice(-60), { id: ++lineId, who, text }]);
  }, []);

  const onMessage = useCallback(
    (m: Msg) => {
      clearTimeout(answered.current);
      setLaptop("online");
      switch (m.t) {
        case "status":
          working.current = Boolean(m.busy);
          if (m.busy) setPhase((p) => (p === "idle" ? "thinking" : p));
          break;
        case "working":
          working.current = true;
          setPhase("thinking");
          break;
        case "notify":
          add("note", String(m.text));
          break;
        case "ask":
          setAsk({ id: String(m.id), text: String(m.text) });
          setPhase("confirm");
          if (navigator.vibrate) navigator.vibrate(60);
          break;
        case "asked":
          setAsk((a) => (a && a.id === m.id ? null : a));
          add("note", m.yes ? "Confirmed." : "Cancelled.");
          setPhase("thinking");
          break;
        case "reply":
          add("owen", String(m.text));
          break;
        case "voice":
          voice.current?.add(m as never);
          break;
        case "done":
          working.current = false;
          setPhase((p) => (p === "speaking" ? p : "idle"));
          break;
        case "busy":
          add("note", "Owen is still working on your last request.");
          break;
        case "stt":
          if (m.token) ticket.current?.({ token: String(m.token), params: m.params as Ticket["params"] });
          else ticketFail.current?.(new Error(String(m.error || "Live hearing isn't available.")));
          ticket.current = ticketFail.current = null;
          break;
      }
    },
    [add],
  );

  const hello = useCallback(() => {
    const l = link.current;
    if (!l) return;
    l.send({ t: "hello", hear: hearRef.current }).catch(() => {});
    clearTimeout(answered.current);
    answered.current = setTimeout(() => setLaptop("offline"), 6000);
  }, []);

  // the pairing, the connection, coming back to the page
  useEffect(() => {
    // what this phone saved (localStorage) can only be read in the browser, after the first paint
    const p = readPair();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPair(p);
    const h = localStorage.getItem("owen.hear") === "1";
    setHear(h);
    hearRef.current = h;
    if (!p) return;
    const v = (voice.current = new Voice());
    v.onSpeaking = (on) => setPhase((ph) => (on ? "speaking" : ph === "speaking" ? (working.current ? "thinking" : "idle") : ph));
    let closed = false;
    Link.open(p, onMessage, (s) => {
      setNet(s);
      if (s === "connected") hello();
    }).then((l) => {
      if (closed) l.close();
      else link.current = l;
    });
    const back = () => {
      if (document.visibilityState === "visible") {
        link.current?.reconnect();
        hello();
      }
    };
    document.addEventListener("visibilitychange", back);
    const ping = setInterval(() => document.visibilityState === "visible" && hello(), 30000);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", back);
      clearInterval(ping);
      link.current?.close();
      link.current = null;
    };
  }, [onMessage, hello]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [lines, words, ask]);

  const send = useCallback(
    (text: string) => {
      text = text.trim();
      if (!text || !link.current) return;
      add("you", text);
      setPhase("thinking");
      link.current.send({ t: "say", rid: String(Date.now()), text, hear: hearRef.current }).catch(() => {
        add("note", "Couldn't reach Owen. Check the connection.");
        setPhase("idle");
      });
    },
    [add],
  );

  const listen = useCallback(async () => {
    const l = link.current;
    if (!l) return;
    voice.current?.unlock();
    setWords("");
    setPhase("listening");
    const t = new Promise<Ticket>((ok, fail) => {
      ticket.current = ok;
      ticketFail.current = fail;
      setTimeout(() => fail(new Error("Owen didn't answer. Is the laptop on?")), 6000);
    });
    l.send({ t: "stt" }).catch(() => {});
    const h = (hearing.current = new Hearing({
      onWords: setWords,
      onEnd: (text) => {
        hearing.current = null;
        setWords("");
        if (text) send(text);
        else setPhase("idle");
      },
      onBilled: (seconds) => link.current?.send({ t: "stt_used", seconds }).catch(() => {}),
      onError: (why) => {
        h.cancel();
        hearing.current = null;
        setWords("");
        add("note", why);
        setPhase("idle");
      },
    }));
    try {
      await h.start(t);
    } catch {
      hearing.current = null;
      add("note", "The microphone isn't allowed. Allow it in Settings → Safari → Microphone, or type instead.");
      setPhase("idle");
    }
  }, [add, send]);

  const tapOrb = () => {
    if (phase === "listening") hearing.current?.finish();
    else if (phase === "speaking") voice.current?.stop();
    else if (phase === "idle") listen();
  };

  const answer = (yes: boolean) => {
    if (!ask) return;
    link.current?.send({ t: "answer", id: ask.id, yes }).catch(() => {});
    setAsk(null);
    setPhase("thinking");
  };

  const toggleHear = () => {
    const on = !hear;
    setHear(on);
    hearRef.current = on;
    localStorage.setItem("owen.hear", on ? "1" : "0");
    if (on) voice.current?.unlock();
    else voice.current?.stop();
    link.current?.send({ t: "hear", on }).catch(() => {});
  };

  if (pair === undefined) return <main className="screen" />;
  if (!pair) return <Unpaired />;

  const online = net === "connected" && laptop !== "offline";
  const dot = net !== "connected" ? "Connecting…" : laptop === "offline" ? "Laptop offline" : laptop === "online" ? "Laptop online" : "Checking…";

  return (
    <main className="screen">
      <header className="top">
        <div className="brand">Owen</div>
        <div className={`pill ${online && laptop === "online" ? "on" : net === "connected" && laptop === "offline" ? "off" : ""}`}>
          <span className="dot" />
          {dot}
        </div>
        <button className={`hear ${hear ? "on" : ""}`} onClick={toggleHear} aria-pressed={hear} aria-label="Hear Owen on phone">
          <Speaker on={hear} />
        </button>
      </header>

      <section className="chat" ref={list}>
        {lines.length === 0 && (
          <p className="hint">Ask anything, or tell Owen what to do on your laptop. Turn on the speaker at the top to hear him here.</p>
        )}
        {lines.map((l) => (
          <div key={l.id} className={`bubble ${l.who}`}>
            {l.text}
          </div>
        ))}
        {phase === "listening" && <div className="bubble you live">{words || "…"}</div>}
      </section>

      {ask && (
        <section className="ask" role="alertdialog" aria-label="Owen asks">
          <p className="ask-title">Owen asks before doing this</p>
          <p className="ask-text">{ask.text}</p>
          <div className="ask-buttons">
            <button className="cancel" onClick={() => answer(false)}>
              Cancel
            </button>
            <button className="confirm" onClick={() => answer(true)}>
              Confirm
            </button>
          </div>
        </section>
      )}

      <footer className="bottom">
        {typing ? (
          <form
            className="typebar"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
              setDraft("");
            }}
          >
            <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type to Owen" enterKeyHint="send" />
            <button type="submit" aria-label="Send">
              ↑
            </button>
            <button type="button" className="ghost" onClick={() => setTyping(false)} aria-label="Back to voice">
              ✕
            </button>
          </form>
        ) : (
          <>
            <button className={`orb ${phase}`} onClick={tapOrb} disabled={!online || phase === "confirm" || phase === "thinking"} aria-label={LABEL[phase]}>
              <span className="glow" />
              <span className="core" />
            </button>
            <p className="label">{online ? LABEL[phase] : dot}</p>
            <div className="row">
              <button className="ghost small" onClick={() => setTyping(true)}>
                Type instead
              </button>
              {phase === "thinking" && (
                <button className="ghost small" onClick={() => link.current?.send({ t: "stop" }).catch(() => {})}>
                  Stop
                </button>
              )}
            </div>
          </>
        )}
      </footer>
    </main>
  );
}

function Unpaired() {
  // the QR link opened while this page was already open: only the part after "#" changed, so read it again
  useEffect(() => {
    const again = () => location.reload();
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, []);
  return (
    <main className="screen center">
      <div className="orb idle still" aria-hidden>
        <span className="glow" />
        <span className="core" />
      </div>
      <h1 className="brand big">Owen</h1>
      <p className="hint">
        This phone isn&apos;t paired yet. On your laptop open Owen&apos;s Control Center → <b>Phone</b>, press <b>Pair my phone</b> and scan the QR
        code with the camera.
      </p>
      <button
        className="ghost small"
        onClick={() => {
          forgetPair();
          location.reload();
        }}
      >
        Try again
      </button>
    </main>
  );
}

function Speaker({ on }: { on: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M11 5 6 9H3v6h3l5 4V5z" />
      {on ? (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </>
      ) : (
        <path d="m22 9-6 6M16 9l6 6" />
      )}
    </svg>
  );
}
