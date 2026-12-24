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
