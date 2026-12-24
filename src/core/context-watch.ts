const patienceSeconds = 3;

// A browser can take the graphics away from a page, and usually gives them back
// within moments. When it doesn't, the picture stands still; the message says so
// until it moves again. Call once per frame: a hidden tab runs no frames, so the
// time it spends without graphics doesn't count.
export function createContextWatch(
  gl: Pick<WebGLRenderingContext, "isContextLost">,
  message: Pick<HTMLElement, "hidden">,
) {
  let lostSeconds = 0;

  return (delta: number) => {
    lostSeconds = gl.isContextLost() ? lostSeconds + delta : 0;
    const hidden = lostSeconds < patienceSeconds;
    if (message.hidden !== hidden) {
      message.hidden = hidden;
    }
  };
}
