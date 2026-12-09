# Side Quest

Send real-life quests to friends that pop up on a map. Sign up with a handle, add friends by @handle, then send them a mission with a pin. They see it in their inbox, get directions and mark it complete; you watch it go Sent → Opened → Completed.

Next.js 16 (App Router) · MapLibre GL 6 · OpenFreeMap tiles (free, no key) · Photon place search (free, no key).

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Storage

- **Local dev:** data goes in `.data/db.json`.
- **Deployed (Vercel etc.):** add a Redis store. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; Vercel's Upstash integration sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which also work. The file store does not work on serverless hosts.

## Notifications

People turn notifications on with the bell on the dashboard (or when sending a timed quest). They get a notification for a new quest, a friend completing their quest, 15 minutes before a timed quest starts, when it starts, and 10 minutes before it ends (for the person doing it).

- **Web push** delivers them even when Side Quest is closed. It needs VAPID keys:

  ```bash
  npx web-push generate-vapid-keys
  ```

  Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` or `https:` URL you control, which push services can use to reach you). Locally these live in `.env.local`. Changing the keys invalidates every device's subscription; devices re-subscribe the next time the app opens.
- **Without VAPID keys**, or in browsers without push, the open app shows the notifications itself while a Side Quest tab is open.
- **Timed reminders** wait in a queue and go out when `/api/cron/reminders` runs. `vercel.json` schedules it once a day (09:00 UTC), the most often Vercel's Hobby plan allows; set `CRON_SECRET` in the project and Vercel sends it automatically. For on-time reminders, run it every minute: change the schedule to `* * * * *` on a Pro plan, or call the route every minute from an external scheduler with `Authorization: Bearer <CRON_SECRET>`. Open apps also give the queue a nudge each time they refresh, so in local development reminders go out while the app is open. Reminders more than 30 minutes late are dropped.
- **iPhone and iPad** only allow web push for sites added to the home screen.

## Install as an app

Side Quest is a Progressive Web App: it installs with its own icon and window, and installed copies get notifications like any app, even when closed.

- **Chrome, Edge and Android:** the download button in the dashboard header opens the browser's install dialog (it only shows when the browser offers installing). Browsers also offer it from their own menus.
- **iPhone and iPad:** the same button explains Share → Add to Home Screen. Notifications only work in the installed app there (iOS 16.4 or later).
- **Offline:** pages always load from the network; without a connection the service worker shows a small offline page that reloads when the connection returns.
- **Files:** `app/manifest.ts` (the web app manifest), `public/sw.js` (service worker), `public/offline.html`, and the icons in `public/icons/` plus `app/icon.svg` and `app/apple-icon.png`. They are drawn by `node scripts/make-icons.mjs`, which uses the `sharp` package that comes with Next.js.

## How it works

- **Accounts:** a unique @handle (3–20 letters, numbers or underscores), a display name and a password (hashed with scrypt). Signing in sets an httpOnly session cookie that lasts 30 days; only a hash of the token is stored. After 10 failed logins, a handle is locked for 15 minutes.
- **Friends:** add someone by handle to send a request. If they already sent you one, adding them accepts it. You can only send quests to friends.
- **Timed quests:** a quest can have a time window (start now or at a chosen time, 5 minutes to 24 hours long), for things like a meet-up. Lists, cards and the quest page count down; once it ends it can't be completed (5 minutes' grace).
- **Quests:** each quest is visible only to its sender and recipient. Only the recipient can mark it opened or completed. The sender can delete a quest for both people; the recipient can only remove it from their own inbox.
- **API:** routes under `app/api` (`auth/*`, `me`, `friends`, `quests`, `push`, `cron/reminders`). They only accept JSON, which (together with SameSite cookies) blocks cross-site form posts.

| Path | What |
| --- | --- |
| `components/Dashboard.tsx` | Inbox / Sent / Friends tabs with a map of quest pins |
| `components/FriendsPanel.tsx` | Add by handle, requests, friends list |
| `components/Compose.tsx` | New quest form (`/new`) |
| `components/QuestView.tsx` | Full-screen quest (`/q/[id]`) |
| `components/QuestMap.tsx` | MapLibre map, pins, card |
| `lib/users.ts`, `lib/auth.ts` | Accounts, passwords, sessions |
| `lib/friends.ts`, `lib/quests.ts` | Friend graph, quests |
| `lib/store.ts` | Key-value storage (file or Redis) |
| `lib/timing.ts` | Time windows, countdowns and formatting |
| `lib/alerts.ts` | What each person is notified about, shared by push and the in-page notifier |
| `lib/push.ts`, `lib/reminders.ts` | Push subscriptions and sending; the timed-reminder queue |
| `lib/notify.ts`, `components/Notifier.tsx` | Browser side: permission, push subscription, in-page fallback |
| `public/sw.js` | Service worker: shows pushes, opens the quest when one is tapped |
| `lib/mapStyle.ts` | Map colors and layers |
| `scripts/copy-maplibre-worker.mjs` | Copies MapLibre's worker into `public/` (runs on install, dev and build) |
