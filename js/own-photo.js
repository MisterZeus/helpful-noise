// Keeps the reader's own photo in this browser's local storage for 24 hours, so
// it's still there after a reload. Only the 4:3 crop the page uses is kept, as a
// JPEG. It never leaves the device.
//
// A page can't delete anything while it's closed. So a photo past its time is
// removed when it runs out if the page is open, or else at the next visit,
// before anything can use it.

const KEY = "helpful-noise:own-photo";  // greeky.org's pages share one storage
export const KEEP_MS = 24 * 60 * 60 * 1000;

/** Keep a canvas as the photo. Returns false if the browser won't store it. */
export function keepPhoto(canvas) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ saved: Date.now(), image: canvas.toDataURL("image/jpeg", 0.92) }));
    return true;
  } catch {  // storage is full or switched off
    forgetPhoto();
    return false;
  }
}

export function forgetPhoto() {
  try { localStorage.removeItem(KEY); } catch { /* storage is switched off */ }
}

/** The kept photo as { blob, left }, with `left` in ms, or null. */
export function keptPhoto() {
  try {
    const { saved, image } = JSON.parse(localStorage.getItem(KEY)) ?? {};
    const left = saved + KEEP_MS - Date.now();
    // A time in the future means the clock was changed: don't trust it.
    if (!(left > 0 && left <= KEEP_MS) || !image.startsWith("data:image/jpeg;base64,")) throw new Error("Out of date");
    const bytes = Uint8Array.from(atob(image.slice(image.indexOf(",") + 1)), c => c.charCodeAt(0));
    return { blob: new Blob([bytes], { type: "image/jpeg" }), left };
  } catch {
    forgetPhoto();
    return null;
  }
}
