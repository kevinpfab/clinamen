# clinamen

An interactive tribute to Céleste Boursier-Mougenot's *clinamen*: porcelain
bowls drift on a round pool in a sunlit hall and sound microtonal tones when
they meet. It runs full screen in the browser, on Three.js and Web Audio.

To begin, touch the bowl on the title screen or press Enter, three times. Then
drag a bowl to move it, drag elsewhere or use the arrow keys to look around, and
scroll, pinch, or press plus and minus to move closer and farther.

## Commands

    bun install
    bun run dev         # development server, with tuning controls and frame diagnostics
    bun run lint        # oxlint and the type checker
    bun test
    bun run build       # type-check and build into dist/
    bun run gen:assets  # make the icons and the share image

In development, `?skipIntro` opens straight on the pool.

## A frame

`src/main.ts` creates the renderer and loads `src/app.ts`, which puts the piece
together and runs each frame in this order:

1. The bowls drift, collide, and ring; collisions send out ripples and tones.
2. The intro, while it lasts, and the keyboard move the camera.
3. The water's height field advances in fixed steps, and the wall jets are added
   to it.
4. The room takes in the new water and bowls: shadows and the mirror image.
5. The scene is drawn.

## Where to change things

- **Sun, pool colors, floor gloss**: `src/room/settings.ts`. The room's shaders
  read these as constants.
- **Hall, floor, water, and porcelain**: the shaders in `src/room/shaders/`. They
  share one description of the room, so light, shadows, and reflections agree.
- **Pool size and resting camera**: `updateWorldSize` in `src/app.ts` and
  `src/core/camera-controls.ts`.
- **Bowls**: number, size, and motion in `src/config.ts`; shape in
  `src/bowls/geometry.ts`; glaze in `src/room/porcelain.ts`.
- **Currents**: `src/physics/flow.ts`.
- **Sound**: `src/audio/`.
- **Title sequence**: `src/intro/`.

[DESIGN.md](DESIGN.md) records what the piece should be and what was decided.

## Releases

A version is a tag. Pushing one makes
[the release workflow](.github/workflows/release.yml) check, build, and publish
that commit:

    git tag v0.2.0
    git push origin v0.2.0

- Tags look like `vMAJOR.MINOR.PATCH`. The version in `package.json` is not used.
- The release holds `clinamen.tar.gz`, which is `dist/` plus a `build-info.json`
  naming the version and commit, and its SHA-256. The release notes list what the
  website needs.
- A run that fails before publishing can be run again. A published version never
  changes: fix the problem and use a new tag.
- Once, in the repository settings: turn on release immutability, under
  General → Releases.

## On the website

The kevinpfabdotcom repository serves the piece at
<https://kevinpfab.com/clinamen/>. To deploy a version, put its tag, archive URL,
SHA-256, and commit in that repository's manifest; to go back, put the old ones
back. Its build should then:

1. Download the archive and stop if the SHA-256 differs. Never take "latest", and
   never fall back to an older copy.
2. Unpack it into the gitignored `public/clinamen/`, replacing what was there, and
   check `build-info.json` against the manifest.

The host needs to:

- Redirect `/clinamen` to `/clinamen/`, or the relative asset paths break.
- Allow the inline script in `index.html` if it sends a strict content security
  policy. Without it, a failed download leaves a black page instead of a message.
