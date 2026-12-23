// Just past the fade in style.css.
const fadeOutMs = 1700;

// The wordmark, the sound notice, and a hint that appears when a visitor
// hesitates.
export function createTitleOverlay() {
  const overlay = document.createElement("div");
  overlay.className = "intro";

  const word = document.createElement("div");
  word.className = "intro__word";

  // The page has its own lasting heading; these are its picture.
  const title = document.createElement("div");
  title.className = "intro__title";
  title.setAttribute("aria-hidden", "true");
  title.textContent = "clinamen";

  const reflection = document.createElement("div");
  reflection.className = "intro__title-reflection";
  reflection.setAttribute("aria-hidden", "true");
  reflection.textContent = "clinamen";

  const hint = document.createElement("p");
  hint.className = "intro__hint";
  hint.textContent = "touch the bowl or press enter three times to begin";

  word.append(title, reflection, hint);

  const notice = document.createElement("p");
  notice.className = "intro__notice";
  notice.textContent = "sound on for this experience";

  overlay.append(word, notice);
  document.body.append(overlay);

  let hintTimer = 0;

  function hideHint() {
    window.clearTimeout(hintTimer);
    overlay.classList.remove("is-idle");
  }

  return {
    hideHint,

    showHintAfter(delayMs: number) {
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => {
        overlay.classList.add("is-idle");
      }, delayMs);
    },

    fadeOut() {
      overlay.classList.add("is-leaving");
      window.setTimeout(() => {
        overlay.remove();
      }, fadeOutMs);
    },

    dispose() {
      window.clearTimeout(hintTimer);
      overlay.remove();
    },
  };
}
