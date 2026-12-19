# Anime mirror 3D

Live face and body motion capture that drives a toon-shaded 3D anime avatar (VRM), filmed through a flat 2D-style camera in front of an illustrated room.

- Tracks head rotation, 52 facial expression shapes, eye gaze, shoulders, arms and fingers (MediaPipe).
- Renders VRM avatars with three.js and @pixiv/three-vrm. Load your own `.vrm` (for example from VRoid Studio).
- Pink room, blue room or green screen backgrounds.

- Upper body and Full body modes; a girl and a boy (the boy has all 52 face shapes).

See [docs](docs/README.md) for six images that explain how it works.

Open the GitHub Pages site, allow the camera, sit back so your shoulders are in view, and press **Recenter**.

## Next.js studio

The npm workspaces share one install and build. The studio is available at both `/` and `/studio`. The standalone GitHub Pages site still uses the root `index.html`, and the saved versions stay on the `v1.0` to `v4.0` branches.

```text
apps/web/
  app/                      Routes, root layout and global styles
  components/avatar/        Reusable VRM stage, appearance types and stage styles
  features/studio/          Studio screen, controls, settings and saved preferences
packages/avatar-engine/
  src/                      Camera capture, tracking, pose solving and rendering
  test/                     Engine regression tests
```

Keep route files thin. Use `@/` for imports within `apps/web` and import the engine through `@anime/avatar-engine`. The stage creates and disposes the engine in the browser. Studio preferences stay in local storage.

Run these commands from the repository root with Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:3000. Login is not added yet.

**Auto mode (default):** like a real video call. Sit close to the camera and she sits at her desk; stand up (at the laptop, or step back so your legs show) and she stands up too; sit back down and she returns to the desk. Upper body and Full body still fix the view by hand.

To reuse the avatar in another client component, import the stage directly.

```tsx
import AnimeAvatar from '@/components/avatar/AnimeAvatar';

<AnimeAvatar character="girl" mode="upper" background="pink" ref={ref} />
// ref.current.startCamera()
```

**Phone in hand:** hold your phone and she holds an anime phone in the same hand, screen facing the same way as yours. Google's object detector runs on your device about three times a second and is only allowed to report phones; nothing from your camera picture is shown or sent. Turn it off with the "Phone in hand" setting.

## Privacy

- **Nothing leaves the device.** The camera picture is processed on the phone or laptop. Only the anime character is shown; no video is recorded, saved or uploaded.
- **One-person lock.** The avatar follows one person. Anyone else seen in the room, and their hands, are ignored, even when you step out for a moment. After 3 seconds without you, the next person can be tracked.
- **Pause camera** (button, or the P key). Turns the camera off at once (its light goes out). She sits still with a "Be right back" sign. Only a tap turns it back on.
- **Auto-pause.** Leaving the tab or app pauses the camera immediately. Coming back does not restart it by itself.
- Phone detection reports only phones. Nothing from the real phone or room is drawn.

## Anime circle (anonymous community), first version

Open `/community`. Students join with an email code, pick a made-up name and the girl or boy avatar, and post to a group feed with likes and comments. Nobody (not even admins in the app) sees an email, phone number or real name.

- **Anime selfies only:** pictures in posts come from the anime camera (only the avatar drawing). There is no real-photo upload.
- **Give-away blocker:** phone numbers, emails, @handles and chat links are refused in names, posts and comments (checked in the app and again in the database).
- **Safety:** report a post or a student, block a student, and an Admin tab to hide posts, suspend accounts and close reports.

### Demo mode (works now)

With no settings, everything is saved only in that browser, and the 6-digit code is shown on screen instead of emailed. The first account made in a browser is the admin, so the admin page can be shown.

### Go live with Supabase (free tier)

1. Create a project at supabase.com.
2. In the SQL editor, run `supabase/migrations/0001_community.sql`.
3. Authentication > Email: make sure email sign-in is on. In Email Templates > Magic Link, include `{{ .Token }}` so students get a 6-digit code.
4. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the Project URL and anon key (Project Settings > API).
5. `npm install`, then `npm run dev`. The yellow demo banner disappears.
6. Make the first admin in the SQL editor: `update public.profiles set role = 'admin' where handle = 'TheirName';`

Tests: `npm test --workspace @anime/web`.

## Activities (for the demo)

She notices what you are doing and shows a small label in the corner:

| You | She | Label |
|---|---|---|
| Hold your phone | holds an anime phone | 📱 On phone |
| Close your eyes for 2 s at the desk (head on the desk too) | dozes with floating Z z z | 😴 Dozing off |
| Smile | smiles with sparkles | 😊 Smiling |
| Squats (full body) | squats, with a counter | 🏋️ Squats × n |
| Jumping jacks (full body) | jumps, with a counter | 🤸 Jumping jacks × n |
| Lie down (full body) | lies on an anime bed | 🛏️ Resting in bed |
| Lie down with eyes closed | sleeps under a blanket, Z z z | 🛏️ Sleeping |
| Sweep with both hands low | sweeps with a broom | 🧹 Sweeping |
| Wipe the desk with one hand | wipes with a cloth | 🧽 Wiping |

Rooms: a Japanese pink room for the girl (shoji screen, round sakura window, lanterns, tatami) and a sporty smoky room for the boy (spotlights, hoop, punching bag, weights, gym floor).

