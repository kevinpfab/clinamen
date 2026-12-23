import "./style.css";
import { createStage } from "./core/stage";

function showMessage(id: string, error: unknown) {
  console.error("clinamen could not start.", error);
  const message = document.getElementById(id);
  if (message) {
    message.hidden = false;
  }
}

// createStage() builds the WebGL renderer synchronously, so an unsupported
// browser throws here rather than in the dynamic import below.
try {
  createStage();
  void import("./app").catch((error) => showMessage("basin-not-loaded", error));
} catch (error) {
  showMessage("basin-no-webgl", error);
}
