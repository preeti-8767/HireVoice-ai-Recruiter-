export const MATCH_LIMIT = 0.6;
export function faceDistance(a, b) {
  if (!a || !b || a.length !== 128 || b.length !== 128) return Infinity;
  return Math.sqrt(a.reduce((sum, value, index) => sum + (value - b[index]) ** 2, 0));
}
// Sustained conditions, not individual frames, produce events. After an event,
// require another full grace period and a 15-second interval before repeating.
export function createSignalGate() {
  const signals = new Map(); let lastEvent = -Infinity;
  return (type, now, grace = 8000) => {
    if (!type) { signals.clear(); return false; }
    for (const key of signals.keys()) if (key !== type) signals.delete(key);
    if (!signals.has(type)) signals.set(type, now);
    if (now - signals.get(type) < grace || now - lastEvent < 15000) return false;
    signals.set(type, now); lastEvent = now; return true;
  };
}
