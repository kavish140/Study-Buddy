/** Called directly from Start/Retake so browsers retain the required user activation. */
export async function enterQuizFullscreen(doc: Document = document): Promise<boolean> {
  if (doc.fullscreenElement || !doc.documentElement.requestFullscreen) return false;
  try {
    await doc.documentElement.requestFullscreen({ navigationUI: "hide" });
    return true;
  } catch {
    // Mobile browsers and embedded views can deny native fullscreen; the runner fills the viewport.
    return false;
  }
}

export async function leaveQuizFullscreen(doc: Document = document) {
  if (doc.fullscreenElement && doc.exitFullscreen) await doc.exitFullscreen().catch(() => {});
}
