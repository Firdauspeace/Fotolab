export function quickValues(recipe) {
  const { exposure = 0, contrast = 0, temp = 0 } = recipe.develop || {};
  return { exposure, contrast, temp };
}

// Keep only changed fields in history, including missing values for pristine photos.
export function changesFor(photos, ids, values) {
  const changes = new Map();
  for (const id of ids) {
    const { recipe } = photos.get(id);
    const before = {}, after = {};
    for (const [key, value] of Object.entries(values)) {
      const old = recipe.develop?.[key];
      if ((old ?? 0) === value) continue;
      before[key] = old;
      after[key] = value;
    }
    if (Object.keys(after).length) changes.set(id, { before, after });
  }
  return changes;
}

export function updatedRecipes(photos, changes, undo = false) {
  const result = new Map();
  for (const [id, { before, after }] of changes) {
    const recipe = photos.get(id)?.recipe;
    if (!recipe) continue;
    const develop = { ...recipe.develop };
    let changed = false;
    for (const [key, value] of Object.entries(undo ? before : after)) {
      // Leave later edits from the full editor alone.
      if (develop[key] !== (undo ? after : before)[key]) continue;
      if (value === undefined) delete develop[key];
      else develop[key] = value;
      changed = true;
    }
    if (!changed) continue;
    const next = { ...recipe, develop };
    if (!Object.keys(develop).length) delete next.develop;
    result.set(id, next);
  }
  return result;
}

export function neighbour(tiles, index, key) {
  if (index < 0) return tiles[0];
  if (key === 'ArrowRight') return tiles[index + 1];
  if (key === 'ArrowLeft') return tiles[index - 1];
  const current = tiles[index], step = key === 'ArrowUp' ? -1 : 1;
  let best;
  for (let i = index + step; tiles[i]; i += step) {
    const tile = tiles[i];
    if (tile.offsetTop === current.offsetTop) continue;
    if (best && tile.offsetTop !== best.offsetTop) break;
    if (!best || Math.abs(tile.offsetLeft - current.offsetLeft) < Math.abs(best.offsetLeft - current.offsetLeft)) best = tile;
  }
  return best;
}
