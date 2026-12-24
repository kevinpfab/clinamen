# clinamen Design Document

## Current Implementation Snapshot

- Full-viewport Three.js scene: a round tiled pool in a white plaster hall in late afternoon. Low sun comes through tall windows on the left and falls across the oak floor, the water, and the bowls.
- The hall, floor, and water are ray-traced in shaders from one shared description of the room, so light, shadows, and reflections agree. The water is physically based: it reflects the hall, refracts the tiles, absorbs color with depth, and casts caustics.
- Bowls are instanced glazed porcelain, lit by the same sun and mirrored in the water. Every ripple is a push into one simulated height field; the wall jets are added from a formula.
- A title sequence opens on one lit bowl in darkness. Three touches bring up the light, pull the camera back, and surface the other bowls.
- Default production density is 100 bowls, with public controls for 10, 50, and 100 bowls plus current pattern selection.
- Interaction includes camera orbit and zoom by pointer, touch, and keyboard, and bowl dragging. A bowl that is dragged or thrown leaves a wake; drifting bowls leave none.
- Audio starts with the first touch. Frame/GPU diagnostics and the tuning panel exist only in development builds.
- Runtime ownership is organized around a composition root plus bowl, physics, input, intro, water, room, UI, and audio modules with explicit disposal paths.

## Vision

Create a full viewport Three.js experience: a clear blue pool in a sunlit white hall, holding drifting white porcelain bowls. The bowls vary in size, move slowly, collide softly, and trigger soothing microtonal tones whose pitch and timbre relate to bowl size. The result should feel minimalist, calm, luminous, and tactile.

## Core Experience

- Full width and height browser app with no marketing page; a short title sequence is the only introduction.
- Clear blue water fills a round pool at the center of the hall.
- White porcelain bowls of varied diameters drift on the water surface.
- Bowls bounce into one another and the basin bounds with gentle, damped movement.
- Collisions emit quiet microtonal tones.
- Collisions send clearly visible rings through the water; the sun draws them on the pool floor.
- Larger bowls produce lower tones; smaller bowls produce higher tones.
- Lighting, shadows, reflections, and subtle water ripples make the scene feel physical.
- The camera opens in a composed overview and supports orbit and zoom.
- The pool is circular and lined with pale blue tiles, set into an oak floor.
- Bowls can be directly dragged; release velocity feeds back into bowl motion, and the wake follows the bowl's real speed.

## Creative Decisions

- Camera: perspective overview, with orbit and zoom by pointer, touch, and keyboard.
- Setting: white plaster hall, tall windows on the left, low late-afternoon sun, oak floor.
- Basin: circular pool lined with pale blue tiles, with flow jets in its wall. Its edge keeps the bowls in.
- Water: clear pool blue that comes from the tiles and from what the water absorbs, not from a painted tint.
- Bowls: empty vessels of warm white porcelain under a clear, glossy glaze, 100 by default.
- Motion: slow drift with strong damping. The water never pushes the bowls; their calm matters more than physical coupling.
- Collisions: soft, with one round ripple that expands across a part of the pool and fades within a few seconds.
- Sound: soft bells blended with singing-bowl tones, long decay, quiet reverb. Pitches come from 19-tone equal temperament; overtones follow bowl size.
- Title: fully black, with light on one bowl only. It has no skip, and nothing drifts until the camera has settled.
- Reduced motion: the camera cuts to the overview instead of traveling, and the bowls are already there.
- Interface: the title, then small glyphs for current pattern and bowl count, with no boxes around them. Text stays readable (WCAG AA) whatever is behind it.
- Tuning controls and frame diagnostics: development builds only.

## Risks and Mitigations

- Browser audio restrictions require a user gesture. The strikes that open the piece are that gesture.
- Too many collision sounds can become busy. Add cooldowns, low gains, and a maximum simultaneous voice count.
- Bowls can jitter if collision resolution is too stiff. Use damping, low speeds, and simple position correction.
- The water can overpower the minimalist design. Ripples should be easy to see and still leave the pool calm with 100 bowls.
- Light and shadow can disagree between separate shaders. Keep every surface asking the same room functions.
