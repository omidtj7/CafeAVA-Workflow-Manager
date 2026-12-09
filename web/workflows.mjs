import { savedPath } from "./layout.mjs";

export function isSaved(workflow) {
  return workflow?.isPersisted === true && workflow.isTemporary !== true &&
    savedPath(workflow.path);
}

export function restoreTabs(store, paths) {
  if (typeof store?.openWorkflowsInBackground !== "function" ||
      typeof store.getWorkflowByPath !== "function") {
    throw new Error("This frontend does not expose background tab restore.");
  }
  if (store.tabsRestored === false || store.isSyncLoading) {
    throw new Error("ComfyUI is still loading workflows. Try again in a moment.");
  }
  const open = new Set(store.openWorkflows.map(workflow => workflow.path));
  const pending = paths.filter(path => !open.has(path));
  const valid = pending.filter(path => isSaved(store.getWorkflowByPath(path)));
  if (valid.length) store.openWorkflowsInBackground({ right: valid });
  const nowOpen = new Set(store.openWorkflows.map(workflow => workflow.path));
  return {
    opened: valid.filter(path => nowOpen.has(path)).length,
    alreadyOpen: paths.length - pending.length,
    unavailable: pending.filter(path => !nowOpen.has(path)),
  };
}

const ROOT_SELECTORS = [
  '[data-testid="workflow-tabs-list"]',
  '.workflow-tabs',
  '[data-testid="workflow-tab-strip"]',
  '.workflow-tabs-container',
];

function nativeLists(doc) {
  const roots = new Set(ROOT_SELECTORS.flatMap(selector =>
    [...doc.querySelectorAll(selector)]));
  return [...roots].map(root =>
    [...root.querySelectorAll('[role="tab"]')].filter(trigger =>
      trigger.querySelector(".workflow-label") ||
      /workflow-tab-trigger-/.test(trigger.id || "") ||
      trigger.closest?.('.workflow-tab, [data-testid="workflow-tab"]')
    )
  ).filter(list => list.length);
}

function tabLabel(trigger) {
  return trigger.querySelector(".workflow-label")?.textContent.trim();
}

function hasExactPath(trigger, path) {
  // Reka's default trigger and content IDs encode the actual TabsTrigger value.
  // The frontend passes the full workflow path as that value.
  return ["data-workflow-path", "data-path"].some(attr =>
    trigger.getAttribute(attr) === path
  ) || [
    [trigger.id, "-trigger-"],
    [trigger.getAttribute("aria-controls"), "-content-"],
  ].some(([id, marker]) => typeof id === "string" &&
    id.includes(marker) && id.slice(id.indexOf(marker) + marker.length) === path);
}

function exactOne(triggers) {
  const unique = [...new Set(triggers)];
  return unique.length === 1 ? unique[0] : null;
}

function matchTab(store, workflow, lists) {
  const rows = store.openWorkflows;
  const index = rows.findIndex(row => row.path === workflow.path);
  if (index < 0 || rows.filter(row => row.path === workflow.path).length !== 1) return null;
  const triggers = [...new Set(lists.flat())];

  // Strongest identity: an actual full path on a native trigger.
  const exact = triggers.filter(trigger => hasExactPath(trigger, workflow.path));
  if (exact.length) return exactOne(exact);

  // The tagged frontend renders options directly in store order. Validate the
  // entire list, the index-generated IDs, and current selection before using it.
  const ordered = lists.filter(list => list.length === rows.length &&
    list.every((trigger, i) =>
      /^workflow-tab-trigger-.+-\d+$/.test(trigger.id || "") &&
      trigger.id.endsWith(`-${i}`) &&
      tabLabel(trigger) === rows[i].filename?.trim() &&
      (trigger.getAttribute("aria-selected") === "true") ===
        (rows[i].path === store.activeWorkflow?.path)
    )).map(list => list[index]);
  if (ordered.length) return exactOne(ordered);

  // A unique complete label is sufficient when no other open workflow has
  // that title. Never guess from a clipped title, prefix, or duplicate.
  const label = workflow.filename?.trim();
  if (!label || rows.filter(row => row.filename?.trim() === label).length !== 1) return null;
  return exactOne(triggers.filter(trigger => tabLabel(trigger) === label));
}

export function nativeTabDiagnostics(store, doc) {
  const lists = nativeLists(doc);
  const triggers = [...new Set(lists.flat())];
  const rows = store?.openWorkflows ?? [];
  const pathIds = triggers.filter(trigger =>
    rows.some(row => hasExactPath(trigger, row.path))).length;
  const indexed = triggers.filter(trigger =>
    /^workflow-tab-trigger-.+-\d+$/.test(trigger.id || "")).length;
  const labels = triggers.filter(trigger => !!tabLabel(trigger)).length;
  const selected = triggers.filter(trigger =>
    trigger.getAttribute("aria-selected") === "true").length;
  return `v0.1.1 · Open: ${rows.length} · Native: ${triggers.length} · Path IDs: ${pathIds} · Index IDs: ${indexed} · Labels: ${labels} · Selected: ${selected}`;
}

export function selectNativeTab(store, workflow, doc) {
  if (store.activeWorkflow?.path === workflow.path) return;
  const lists = nativeLists(doc);
  const target = matchTab(store, workflow, lists);
  if (!target || target.disabled || target.getAttribute("aria-disabled") === "true") {
    throw new Error("CafeAVA could not identify the matching tab. " +
      nativeTabDiagnostics(store, doc) + ". Use ComfyUI’s top bar to switch.");
  }
  // Reka uses mousedown for mouse activation, even in manual keyboard mode.
  const Mouse = doc.defaultView?.MouseEvent ?? MouseEvent;
  target.dispatchEvent(new Mouse("mousedown", {
    bubbles: true, cancelable: true, button: 0, buttons: 1, view: doc.defaultView,
  }));
}
