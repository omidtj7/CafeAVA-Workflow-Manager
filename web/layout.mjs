export const FORMAT = "CafeAVA-Workflow-Layout";
export const VERSION = 1;
export const MAX_BYTES = 2 * 1024 * 1024;
export const COLORS = ["#76cdbd", "#e4b165", "#aaa0ee", "#e487a2", "#82aee9"];

export function blankLayout() {
  return { groups: [], assignments: {}, order: [], snapshot: [] };
}

export function savedPath(value) {
  return typeof value === "string" && value.length <= 2048 &&
    /^workflows\/.+\.json$/i.test(value) && !/[\\\x00-\x1f]/.test(value) &&
    value.split("/").every(part => part && part !== "." && part !== "..");
}

export function encodeLayout(layout) {
  return JSON.stringify({ format: FORMAT, version: VERSION, state: layout });
}

export function decodeLayout(raw) {
  if (new TextEncoder().encode(raw).length > MAX_BYTES) {
    throw new Error("The layout is larger than 2 MB.");
  }
  const doc = JSON.parse(raw);
  const native = doc?.format === FORMAT;
  const legacy = doc?.format === "ComfyUI-Tab-Manager-Layout" ||
    (!doc?.format && (doc?.state?.groups || doc?.groups));
  if ((!native && !legacy) || (native && doc.version !== VERSION)) {
    throw new Error("This layout format or version is unsupported.");
  }
  const state = doc.state ?? doc;
  if (!Array.isArray(state.groups) || state.groups.length > 2000 ||
      !state.assignments || typeof state.assignments !== "object" ||
      Array.isArray(state.assignments)) {
    throw new Error("The layout is missing its group or assignment data.");
  }
  const ids = new Set();
  const groups = state.groups.map(group => {
    if (typeof group?.id !== "string" || !group.id || group.id.length > 256 ||
        typeof group.name !== "string" || !group.name.trim() || ids.has(group.id)) {
      throw new Error("The layout contains an invalid or duplicate group.");
    }
    ids.add(group.id);
    return {
      id: group.id, name: group.name.slice(0, 80),
      color: /^#[\da-f]{6}$/i.test(group.color) ? group.color : COLORS[0],
      collapsed: Boolean(group.collapsed), parentId: group.parentId ?? null,
    };
  });
  const parents = new Map(groups.map(group => [group.id, group.parentId]));
  for (const group of groups) {
    const visited = new Set([group.id]);
    for (let parent = group.parentId; parent !== null; parent = parents.get(parent)) {
      if (visited.has(parent) || !ids.has(parent)) {
        throw new Error("A group points to a missing or circular parent.");
      }
      visited.add(parent);
    }
  }
  const assignments = Object.fromEntries(
    Object.entries(state.assignments).filter(([path, id]) => savedPath(path) && ids.has(id))
  );
  const paths = list => Array.isArray(list) ? [...new Set(list.filter(savedPath))] : [];
  const order = paths(native ? state.order : state.ui?.workflowOrder);
  const snapshot = paths(native ? state.snapshot : state.ui?.restorePaths);
  return {
    groups, assignments, order,
    snapshot: legacy && !snapshot.length ? Object.keys(assignments) : snapshot,
  };
}

export function organize(layout, path, groupId, beforePath) {
  if (groupId) layout.assignments[path] = groupId;
  else delete layout.assignments[path];

  if (path === beforePath) return;
  const order = layout.order.filter(item => item !== path);
  const index = order.indexOf(beforePath);
  order.splice(index < 0 ? order.length : index, 0, path);
  layout.order = order;
}

export function removeGroup(layout, id) {
  const parent = layout.groups.find(group => group.id === id).parentId;
  layout.groups = layout.groups.filter(group => group.id !== id);
  for (const group of layout.groups) {
    if (group.parentId === id) group.parentId = parent;
  }
  for (const [path, groupId] of Object.entries(layout.assignments)) {
    if (groupId !== id) continue;
    if (parent) layout.assignments[path] = parent;
    else delete layout.assignments[path];
  }
}
