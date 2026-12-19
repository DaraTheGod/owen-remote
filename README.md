# Owen Remote (private)

The phone website for Owen: talk to Owen on the laptop from an iPhone, from anywhere.

```
iPhone (this site)  ⇄  Ably relay  ⇄  Owen on the laptop
```

- **Live words:** the talk orb sends the mic straight to AssemblyAI with a short ticket from Owen, so the words show
  while you talk and the AssemblyAI key stays on the laptop.
- **Replies:** they come back as chat bubbles, and as Owen's voice when the speaker switch is on.
- **Risky actions:** they show an amber card with Confirm / Cancel.
- **Locked messages:** every message is locked with the pairing key from the QR code (AES-256-GCM), so neither Ably
  nor Vercel can read them.

Owen's side lives in `owen/remote/` of the owen-assistant repo (see its `docs/phone.md`).

## Deploy (once)

1. vercel.com → **Add New → Project** → import **owen-remote**.
2. Before deploying, open **Environment Variables** and add `ABLY_API_KEY` with the same Ably key that is in Owen's
   `.env`.
3. **Deploy.** Every push to `main` deploys again by itself.

## Pair the iPhone

1. In Owen's Control Center → **Phone**: tick "Let my phone talk to Owen", enter this site's address, press **Save**.
2. Press **Pair my phone**, scan the QR code with the iPhone camera and open the link.
3. In Safari: Share → **Add to Home Screen**.

## Develop

```bash
npm install
npm run dev      # http://localhost:3000 (the mic needs https on a phone: test the mic on the deployed site)
npm run build
npx eslint .
```

| File | What it does |
|---|---|
| `app/owen.tsx` | the screen (orb, chat, live words, Confirm card, typing, speaker switch) |
| `app/api/token/route.ts` | the Ably ticket for the phone's own channel |
| `lib/box.ts` | message locking (the same as Owen's `box.py`) |
| `lib/link.ts` | the Ably connection |
| `lib/hearing.ts` and `public/pcm-worklet.js` | mic → 16 kHz → AssemblyAI |
| `lib/voice.ts` | plays Owen's voice in order |
| `lib/pair.ts` | reads the pairing from the QR link |
