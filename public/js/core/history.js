// Undo / redo of recipe snapshots for one editor session.
const MAX = 100;
const ids = new WeakMap(); let next = 1;
const blobId = b => { if (!ids.has(b)) ids.set(b, next++); return ids.get(b); };
const isBlob = v => v && typeof v === 'object' && Object.prototype.toString.call(v) === '[object Blob]';
// What counts as a change: everything but the detected faces (found in the background, not an edit).
export const recipeKey = r => JSON.stringify(r, (k, v) => (k === 'faces' ? undefined : isBlob(v) ? `blob#${blobId(v)}` : v));

export class History {
  constructor(initial, keyOf = recipeKey) { this.keyOf = keyOf; this.items = [initial]; this.keys = [keyOf(initial)]; this.i = 0; }
  get canUndo() { return this.i > 0; }
  get canRedo() { return this.i < this.items.length - 1; }
  // Record a state; false when it equals the current one.
  push(snap) {
    const k = this.keyOf(snap);
    if (k === this.keys[this.i]) return false;
    this.items.length = this.keys.length = this.i + 1;
    this.items.push(snap); this.keys.push(k); this.i++;
    if (this.items.length > MAX) { this.items.shift(); this.keys.shift(); this.i--; }
    return true;
  }
  undo() { return this.canUndo ? this.items[--this.i] : null; }
  // jump to any step (History panel)
  go(n) { if (n < 0 || n >= this.items.length) return null; this.i = n; return this.items[n]; }
  get steps() { return this.items; }
  redo() { return this.canRedo ? this.items[++this.i] : null; }
}
