/** Budget cue playback before the final three-second countdown. Brian clips are CBR 48 kbps. */
export function guidedPrepSeconds(text: string, spoken: boolean, clipBytes?: number, rate = 1): number {
  if (!spoken) return 4;
  const speech = clipBytes != null && clipBytes > 0
    ? clipBytes / 6000
    : text.trim().split(/\s+/).length / (2.3 * Math.max(.75, Math.min(1.45, rate)));
  return Math.max(7, Math.min(35, Math.ceil(speech + 3.7)));
}
