export function belongsTo(folder, parent) {
  return !parent || (parent === '__none' ? !folder : folder === parent || !!folder?.startsWith(parent + '/'));
}

export function folderTree(paths) {
  const children = new Map();
  for (const path of paths) {
    let parent = '';
    for (const part of path.split('/')) {
      const key = parent ? parent + '/' + part : part;
      if (!children.has(parent)) children.set(parent, new Set());
      if (key) children.get(parent).add(key);
      parent = key;
    }
  }
  const result = [];
  function visit(parent) {
    for (const path of children.get(parent) || []) {
      result.push(path);
      visit(path);
    }
  }
  visit('');
  return result;
}

export function remapFolder(path, from, to) {
  return belongsTo(path, from) ? to + path.slice(from.length) : path;
}

export function importPath(root, relative) {
  const parts = relative.split('/').filter(Boolean);
  return [root, ...parts.slice(1, -1)].filter(Boolean).join('/');
}
