import assert from "node:assert/strict";
import test from "node:test";
import { blankLayout, decodeLayout, encodeLayout, organize, removeGroup } from "../web/layout.mjs";
import { restoreTabs, selectNativeTab, nativeTabDiagnostics } from "../web/workflows.mjs";
import { mountPanel } from "../web/panel.mjs";

const a = { path: "workflows/Moss/Portrait.json", filename: "Portrait", isPersisted: true };
const b = { path: "workflows/Krea/Portrait.json", filename: "Portrait", isPersisted: true };
const c = { path: "workflows/Krea/Upscale.json", filename: "Upscale", isPersisted: true };
const draft = { path: "workflows/Unsaved Workflow.json", filename: "Draft", isTemporary: true };
const missing = "workflows/Old.json";
const legacy = {
  groups: [
    { id: "krea", name: "Krea", color: "#000abc", parentId: null },
    { id: "portrait", name: "Portraits", color: "#ff00ff", parentId: "krea", collapsed: true },
  ],
  assignments: { [a.path]: "portrait", [b.path]: "krea", "workflows/../bad.json": "krea", "session:foo": "krea" },
  ui: { restorePaths: [b.path, c.path, missing], workflowOrder: [b.path, a.path] },
};

test("imports the v1.2.0 export and disk layouts, stripping unsafe and transient paths", () => {
  const snapshot = decodeLayout(JSON.stringify({ format: "ComfyUI-Tab-Manager-Layout", version: 1, state: legacy }));
  assert.deepEqual(snapshot, decodeLayout(JSON.stringify(legacy)));
  assert.deepEqual(snapshot.assignments, { [a.path]: "portrait", [b.path]: "krea" });
  assert.deepEqual(snapshot.order, [b.path, a.path]);
  assert.deepEqual(snapshot.snapshot, [b.path, c.path, missing]);
  assert.equal(snapshot.groups[1].parentId, "krea");
  assert.equal(snapshot.groups[1].collapsed, true);
  assert.deepEqual(decodeLayout(encodeLayout(snapshot)), snapshot);
  assert.deepEqual(decodeLayout(JSON.stringify({ ...legacy, ui: {} })).snapshot, [a.path, b.path]);
});

test("rejects cycles and unsupported layouts", () => {
  const circular = structuredClone(legacy);
  circular.groups[0].parentId = "portrait";
  assert.throws(() => decodeLayout(JSON.stringify(circular)), /circular parent/);
  assert.throws(() => decodeLayout(JSON.stringify({ format: "unknown", state: legacy })), /unsupported/);
  assert.throws(() => decodeLayout(JSON.stringify({ nodes: [], links: [] })), /unsupported/);
});

test("moves and reorders exact workflow paths and keeps children when removing a group", () => {
  const state = decodeLayout(JSON.stringify(legacy));
  organize(state, a.path, "krea", b.path);
  assert.deepEqual(state.order, [a.path, b.path]);
  assert.equal(state.assignments[a.path], "krea");
  removeGroup(state, "krea");
  assert.equal(state.groups[0].parentId, null);
  assert.deepEqual(state.assignments, {});
  assert.deepEqual(state.snapshot, [b.path, c.path, missing]);
});

test("reopens only known saved paths in the background and leaves active draft in place", () => {
  const store = makeStore();
  assert.deepEqual(restoreTabs(store, [a.path, c.path, missing, draft.path]), {
    opened: 1, alreadyOpen: 2, unavailable: [missing],
  });
  assert.deepEqual(store.openWorkflows, [a, b, draft, c]);
  assert.equal(store.activeWorkflow, draft);
  store.tabsRestored = false;
  assert.throws(() => restoreTabs(store, [c.path]), /still loading/);
});

test("only presses a verified native trigger, including when two filenames match", () => {
  globalThis.MouseEvent = Event;
  const store = makeStore();
  const calls = [];
  const document = nativeDocument(store, calls);
  selectNativeTab(store, b, document);
  assert.deepEqual(calls, [b.path]);
  selectNativeTab(store, b, document);
  assert.deepEqual(calls, [b.path]);
  document.querySelectorAll = () => [];
  assert.throws(() => selectNativeTab(store, draft, document), /could not identify/);
  assert.equal(store.activeWorkflow, b);
});

test("finds a duplicate-name tab using native path IDs without test IDs", () => {
  const store = makeStore();
  const calls = [];
  const doc = nativeDocument(store, calls, {mode: "path", noTestIds: true});
  selectNativeTab(store, {...b}, doc);
  assert.deepEqual(calls, [b.path]);
  assert.match(nativeTabDiagnostics(store, doc), /Native: 3 · Path IDs: 3/);
});

test("uses aria-controls path even when custom index IDs are inconsistent", () => {
  const store = makeStore();
  const calls = [];
  const doc = nativeDocument(store, calls, {mode: "controls"});
  selectNativeTab(store, b, doc);
  assert.deepEqual(calls, [b.path]);
});

test("resolves a unique complete name but refuses ambiguous duplicates", () => {
  const store = makeStore();
  store.openWorkflows.push(c);
  const calls = [];
  const doc = nativeDocument(store, calls, {mode: "labels", noTestIds: true});
  selectNativeTab(store, c, doc);
  assert.deepEqual(calls, [c.path]);
  assert.throws(() => selectNativeTab(store, b, doc), /could not identify/);
  assert.deepEqual(calls, [c.path]);
});

test("selects the correct duplicate among 109 open tabs with path IDs", () => {
  const store = makeStore();
  store.openWorkflows.push(...Array.from({length: 106}, (_, i) => ({
    path: `workflows/Folder${i}/Portrait.json`, filename: "Portrait"
  })));
  const calls = [];
  const doc = nativeDocument(store, calls, {mode: "controls", noTestIds: true});
  selectNativeTab(store, store.openWorkflows[108], doc);
  assert.deepEqual(calls, [store.openWorkflows[108].path]);
  assert.match(nativeTabDiagnostics(store, doc), /Open: 109 · Native: 109 · Path IDs: 109/);
});

test("mounts the panel and persists grouping, search, and explicit migration", async () => {
  const store = makeStore();
  const calls = [];
  const copied = [];
  const doc = nativeDocument(store, calls);
  globalThis.document = Object.assign(doc, {
    createElement: tag => new Element(tag),
    createDocumentFragment: () => new Element("#fragment"),
  });
  globalThis.window = new EventTarget();
  const saved = new Map();
  globalThis.localStorage = {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  };
  const container = new Element("div");
  const mount = () => mountPanel(container, {
    extensionManager: { workflow: store },
    api: {
      user: "test",
      getUserData: async path => {
        copied.push(path);
        return new Response(JSON.stringify(legacy));
      },
    },
  });
  const key = "CafeAVA.WorkflowManager.v1.test";
  let unmount = mount();
  try {
    const root = () => container.children[0].shadowRoot;
    const byText = text => all(root()).find(el => el.tag === "button" && el.textContent === text);
    const byLabel = text => all(root()).find(el => el.getAttribute("aria-label") === text);
    const update = (el, name) => el.dispatchEvent(new Event(name, { cancelable: true }));
    const click = async text => {
      const el = byText(text);
      assert.ok(el, text);
      update(el, "click");
      await new Promise(resolve => setImmediate(resolve));
    };
    await click("+ Group");
    byLabel("Group name").value = "Moss";
    update(all(root()).find(el => el.tag === "form"), "submit");
    let data = decodeLayout(saved.get(key));
    assert.equal(data.groups[0].name, "Moss");
    const select = all(root()).find(el => el.tag === "select");
    select.value = data.groups[0].id;
    update(select, "change");
    assert.equal(decodeLayout(saved.get(key)).assignments[a.path], data.groups[0].id);
    const search = byLabel("Find an open workflow");
    search.value = "krea";
    update(search, "input");
    assert.equal(all(root()).filter(el => el.className === "open").length, 1);
    search.value = "";
    update(search, "input");
    await click("Read old layout");
    assert.deepEqual(copied, ["ComfyUI-Tab-Manager/settings.json"]);
    assert.equal(decodeLayout(saved.get(key)).groups[0].name, "Moss");
    await click("Replace CafeAVA layout");
    assert.equal(decodeLayout(saved.get(key)).groups[0].name, "Krea");
    assert.equal(decodeLayout(saved.get(key + ".beforeImport")).groups[0].name, "Moss");
    await click("Reopen saved tabs");
    assert.deepEqual(store.openWorkflows, [a, b, draft, c]);
    assert.equal(store.activeWorkflow, draft);
    await click("Upscale");
    assert.deepEqual(calls, [c.path]);
    unmount();
    assert.equal(container.children.length, 0);
    unmount = mount();
    assert.ok(byLabel("Edit group Krea"));
  } finally {
    unmount();
  }
});

function makeStore() {
  const catalog = [a, b, c, draft];
  return {
    openWorkflows: [a, b, draft], activeWorkflow: draft, tabsRestored: true,
    getWorkflowByPath: path => catalog.find(item => item.path === path),
    openWorkflowsInBackground({ right }) {
      this.openWorkflows.push(...right.map(this.getWorkflowByPath));
    },
  };
}

function nativeDocument(store, calls, {mode = "index", noTestIds = false} = {}) {
  const root = {
    querySelectorAll: selector => {
      assert.equal(selector, '[role="tab"]');
      return store.openWorkflows.map((workflow, index) => ({
        id: mode === "path" ? "reka-0-trigger-" + workflow.path :
          mode === "index" ? "workflow-tab-trigger-v-0-" + index : "generic-id-" + index,
        getAttribute(attr) {
          if (attr === "aria-selected") return String(store.activeWorkflow === workflow);
          if (attr === "aria-controls" && mode === "controls") return "reka-0-content-" + workflow.path;
          return null;
        },
        querySelector: selector => selector === ".workflow-label" ? {textContent: workflow.filename} : null,
        dispatchEvent(event) {
          assert.equal(event.type, "mousedown");
          calls.push(workflow.path);
          store.activeWorkflow = workflow;
        },
      }));
    }
  };
  return {
    querySelectorAll(selector) {
      return selector === (noTestIds ? ".workflow-tabs" : '[data-testid="workflow-tabs-list"]')
        ? [root] : [];
    }
  };
}

function all(root) { return [root, ...root.children.flatMap(all)]; }

class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.attrs = new Map();
    this.style = { setProperty() {} };
    this.classList = { toggle() {}, add() {}, remove() {} };
    this.textContent = "";
    this.value = "";
  }
  attachShadow() { this.shadowRoot = new Element("#shadow"); return this.shadowRoot; }
  append(...children) {
    for (const child of children) {
      if (child.tag === "#fragment") this.append(...child.children);
      else { this.children.push(child); child.parent = this; }
    }
  }
  prepend(child) { this.children.unshift(child); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  setAttribute(key, value) { this.attrs.set(key, value); }
  getAttribute(key) { return this.attrs.get(key) ?? null; }
  focus() {}
}
