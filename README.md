# Anime mirror 3D

Live face and body motion capture that drives a toon-shaded 3D anime avatar (VRM), filmed through a flat 2D-style camera in front of an illustrated room.

- Tracks head rotation, 52 facial expression shapes, eye gaze, shoulders, arms and fingers (MediaPipe).
- Renders VRM avatars with three.js and @pixiv/three-vrm. Load your own `.vrm` (for example from VRoid Studio).
- Pink room, blue room or green screen backgrounds.

- Upper body and Full body modes; a girl and a boy (the boy has all 52 face shapes).

See [docs](docs/README.md) for six images that explain how it works.

Open the GitHub Pages site, allow the camera, sit back so your shoulders are in view, and press **Recenter**.

## Next.js version (new)

The app is now also a Next.js project. The old single-page version stays: `index.html` is still the live GitHub Pages site, and the saved versions stay on the `v1.0` to `v4.0` branches.

```
apps/web/                  Next.js app (App Router, TypeScript)
  app/page.tsx             the page
  components/AvatarStudio.tsx   controls: character, room, mode, outfit colours
  components/AnimeAvatar.tsx    the avatar stage, reusable in any screen
packages/avatar-engine/    tracking and avatar engine (three.js, VRM, MediaPipe), shared by web and later the apps
```

Run it on your computer (Node 20 or newer):

```
npm install
npm run dev
```

Then open http://localhost:3000. Login is not added yet.

**Auto mode (default):** like a real video call. Sit close to the camera and she sits at her desk; stand up (at the laptop, or step back so your legs show) and she stands up too; sit back down and she returns to the desk. Upper body and Full body still fix the view by hand.

Use the avatar in another screen:

```tsx
<AnimeAvatar character="girl" mode="upper" background="pink" ref={ref} />
// ref.current.startCamera()
```

**Phone in hand:** hold your phone and she holds an anime phone in the same hand, screen facing the same way as yours. Google's object detector runs on your device about three times a second and is only allowed to report phones; nothing from your camera picture is shown or sent. Turn it off with the "Phone in hand" setting.
