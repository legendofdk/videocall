# Basic Video Call Room

A lightweight 4-person video room built with Next.js, WebRTC, and Supabase Realtime.

## Stack

- Next.js App Router
- Browser WebRTC for audio/video
- Supabase Realtime for presence and signaling
- Ready to deploy on Vercel

## Why Supabase is included

Vercel can host the Next.js app, but a video call still needs a realtime signaling layer so browsers can exchange WebRTC offers, answers, and ICE candidates. This project uses Supabase Realtime for that part.

If you deploy only the static/frontend app to Vercel without a realtime backend or service, the UI will load but people will not be able to connect to each other.

## Local setup

1. Copy `.env.example` to `.env.local`
2. Add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. Install dependencies:

```bash
npm install
```

4. Run locally:

```bash
npm run dev
```

## Supabase setup

1. Create a Supabase project
2. In `Project Settings > API`, copy the project URL and publishable key
3. In `Project Settings > API > Realtime`, make sure Realtime is enabled

No database table is required for this demo because signaling uses Realtime channel presence + broadcast.

## Deploy to Vercel

1. Push this repo to GitHub
2. Import the project into Vercel
3. Add the same env vars in `Project Settings > Environment Variables`
4. Deploy

## Notes

- Room limit is 4 participants
- This is a mesh WebRTC demo, which is fine for small rooms
- The project uses public STUN servers only
- In some strict networks, you may also need a TURN server for more reliable connectivity
