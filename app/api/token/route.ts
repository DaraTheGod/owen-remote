// A short Ably ticket for the phone, good only for its own Owen channel: publish "up", listen "down".
// ABLY_API_KEY is a Vercel setting (never in the code). Messages on the channel are locked with the pairing key,
// so a ticket alone can't read or send anything Owen accepts.

const ID = /^[A-Za-z0-9_-]{22}$/;

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : "";
  if (!ID.test(id)) return Response.json({ error: "not paired" }, { status: 400 });
  const key = process.env.ABLY_API_KEY;
  if (!key) return Response.json({ error: "ABLY_API_KEY is not set on Vercel" }, { status: 500 });
  const keyName = key.split(":")[0];
  const capability = JSON.stringify({ [`owen:${id}:up`]: ["publish"], [`owen:${id}:down`]: ["subscribe"] });
  const r = await fetch(`https://rest.ably.io/keys/${encodeURIComponent(keyName)}/requestToken`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(key), "Content-Type": "application/json" },
    body: JSON.stringify({ keyName, capability, clientId: `phone-${id.slice(0, 8)}`, ttl: 3_600_000, timestamp: Date.now() }),
    cache: "no-store",
  });
  if (!r.ok) return Response.json({ error: `relay refused (${r.status})` }, { status: 502 });
  return Response.json(await r.json(), { headers: { "Cache-Control": "no-store" } });
}
