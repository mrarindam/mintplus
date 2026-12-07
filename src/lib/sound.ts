/**
 * Synthesizes a futuristic, unmistakable 3-tone mint alert chime
 * using pure Web Audio API (no external audio assets needed).
 */
export function playMintAlarmSound(urgent = false): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = urgent
      ? [880, 1174.66, 1567.98, 1174.66, 1567.98]
      : [659.25, 880, 1318.51];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = urgent ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.13 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.26);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Browser autoplay policy may block until user interacts once
  }
}

export function showBrowserNotification(title: string, body: string, url?: string): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    const notif = new Notification(title, {
      body,
      tag: `mintpulse-${title}`,
      requireInteraction: true,
    });
    if (url) {
      notif.onclick = () => {
        window.open(url, "_blank", "noopener,noreferrer");
        notif.close();
      };
    }
  } catch {
    // ignore
  }
}
