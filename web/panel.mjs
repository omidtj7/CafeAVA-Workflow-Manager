import {
  blankLayout, COLORS, decodeLayout, encodeLayout, MAX_BYTES, organize, removeGroup,
} from "./layout.mjs";
import { isSaved, restoreTabs, selectNativeTab, nativeTabDiagnostics } from "./workflows.mjs";

const LEGACY_PATH = "ComfyUI-Tab-Manager/settings.json";
const draftAssignments = new WeakMap();

export function mountPanel(container, app) {
  const host = document.createElement("div");
  host.style.height = "100%";
  container.append(host);
  const root = host.attachShadow({ mode: "open" });
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("./panel.css", import.meta.url);
  const key = `CafeAVA.WorkflowManager.v1.${app.api?.user || "default"}`;
  let layout = blankLayout();
  let stored = null;
  let writable = true;
  let disposed = false;
  let dragged;
  let signature;
  const view = node("section", "panel");
  const header = node("header", "header");
  const titleRow = node("div", "title-row");
  const title = node("h2", "", "Workflows");
  const count = node("span", "count");
  const search = node("input", "search");
  search.type = "search";
  search.placeholder = "Find an open workflow";
  search.setAttribute("aria-label", "Find an open workflow");
  search.addEventListener("input", () => render(true));
  const status = node("div", "status");
  status.setAttribute("role", "status");
  const editor = node("div", "editor");
  const tools = node("details", "tools");
  tools.append(node("summary", "", "Layout & backup"));
  tools.append(node("div", "count", "CafeAVA v0.1.1-preview"));
  const actions = node("div", "actions");
  const restore = button("Reopen saved tabs", () => {
    const report = restoreTabs(workflowStore(), layout.snapshot);
    render(true);
    message(`${report.opened} reopened · ${report.alreadyOpen} already open · ${report.unavailable.length} unavailable`);
    status.title = report.unavailable.join("\n");
  });
  actions.append(
    button("Save open tabs", () => {
      const rows = workflowStore()?.openWorkflows;
      if (!Array.isArray(rows)) throw new Error("The workflow list is unavailable.");
      const paths = rows.filter(isSaved).map(workflow => workflow.path);
      if (!paths.length) throw new Error("There are no saved workflows among the open tabs.");
      edit(next => { next.snapshot = paths; });
      message(`Saved ${paths.length} tab references. ${rows.length - paths.length} drafts skipped.`);
    }),
    restore,
    button("Tab diagnostics", () => message(nativeTabDiagnostics(workflowStore(), document))),
    button("Export layout", () => download(encodeLayout(layout))),
    button("Import JSON", () => picker.click()),
    button("Previous layout", () => {
      const backup = localStorage.getItem(`${key}.beforeImport`);
      if (backup === null) throw new Error("There is no previous layout to preview.");
      previewImport(decodeLayout(backup));
    }),
    button("Read old layout", async () => {
      if (typeof app.api?.getUserData !== "function") {
        throw new Error("Use Import JSON to load an exported Tab Manager layout.");
      }
      const response = await app.api.getUserData(LEGACY_PATH, { cache: "no-store" });
      if (response.status === 404) throw new Error("No old layout found. Use Import JSON if you have a backup.");
      if (!response.ok) throw new Error(`Could not read the old layout (HTTP ${response.status}).`);
      previewImport(decodeLayout(await response.text()));
    }),
  );
  const picker = node("input");
  picker.type = "file";
  picker.accept = ".json,application/json";
  picker.hidden = true;
  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file) return;
    try {
      if (file.size > MAX_BYTES) throw new Error("The layout is larger than 2 MB.");
      previewImport(decodeLayout(await file.text()));
    } catch (error) {
      message(error.message, true);
    }
  });
  tools.append(actions, picker);
  titleRow.append(title, count, button("+ Group", () => editGroup(null)));
  header.append(titleRow, search, tools, status, editor);
  const list = node("main", "groups");
  view.append(header, list);
  root.append(stylesheet, view);

  function message(text, error = false) {
    if (disposed) return;
    status.textContent = text;
    status.title = "";
    status.classList.toggle("error", error);
  }

  function button(label, action, className = "") {
    const control = node("button", className, label);
    control.type = "button";
    control.addEventListener("click", async () => {
      try {
        await action();
      } catch (error) {
        message(error.message, true);
      }
    });
    return control;
  }

  function load() {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) layout = decodeLayout(raw);
      else layout = blankLayout();
      stored = raw;
      writable = true;
    } catch {
      writable = false;
      message("CafeAVA could not read its local layout. Export any visible layout before trying to fix storage.", true);
    }
  }

  function edit(update, backup = false) {
    if (!writable) throw new Error("Layout storage is unavailable.");
    if (localStorage.getItem(key) !== stored) {
      load();
      render(true);
      throw new Error("The layout changed in another window. Review it and try again.");
    }
    const next = structuredClone(layout);
    update(next);
    const raw = encodeLayout(next);
    const validated = decodeLayout(raw);
    if (backup && stored !== null) localStorage.setItem(`${key}.beforeImport`, stored);
    localStorage.setItem(key, raw);
    stored = raw;
    layout = validated;
    render(true);
  }

  function previewImport(incoming) {
    if (disposed) return;
    const expected = stored;
    const text = node("p", "", `Import ${incoming.groups.length} groups, ${Object.keys(incoming.assignments).length} assignments and ${incoming.snapshot.length} tab references?`);
    const footer = node("div", "actions");
    footer.append(button("Replace CafeAVA layout", () => {
      if (expected !== stored) throw new Error("The layout changed. Preview the import again.");
      edit(next => Object.assign(next, incoming), true);
      editor.replaceChildren();
      message("Layout imported. Use Reopen saved tabs to add its saved tabs.");
    }), button("Cancel", () => editor.replaceChildren()));
    editor.replaceChildren(text, footer);
  }

  function editGroup(group, parentId = null) {
    const form = node("form", "group-form");
    const name = node("input");
    name.placeholder = "Group name";
    name.setAttribute("aria-label", "Group name");
    name.maxLength = 80;
    name.required = true;
    name.value = group?.name ?? "";
    const color = node("input");
    color.type = "color";
    color.setAttribute("aria-label", "Group color");
    color.value = group?.color ?? COLORS[layout.groups.length % COLORS.length];
    const save = node("button", "primary", group ? "Save" : "Create");
    save.type = "submit";
    const footer = node("div", "actions");
    footer.append(save, button("Cancel", () => editor.replaceChildren()));
    if (group) {
      footer.append(button("Add subgroup", () => editGroup(null, group.id)));
      footer.append(button("Remove group", () => {
        editor.replaceChildren(
          node("p", "", `Remove “${group.name}”? Its items will move up one level.`),
          button("Remove", () => {
            edit(next => removeGroup(next, group.id));
            editor.replaceChildren();
          }),
          button("Cancel", () => editor.replaceChildren()),
        );
      }));
    }
    const fields = node("div", "fields");
    fields.append(name, color);
    form.append(fields, footer);
    form.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (!name.value.trim()) throw new Error("Enter a group name.");
        edit(next => {
          const values = { name: name.value.trim(), color: color.value };
          if (group) {
            const target = next.groups.find(item => item.id === group.id);
            if (!target) throw new Error("This group has been removed.");
            Object.assign(target, values);
          } else {
            next.groups.push({ id: crypto.randomUUID(), ...values, parentId, collapsed: false });
          }
        });
        editor.replaceChildren();
        message("");
      } catch (error) {
        message(error.message, true);
      }
    });
    editor.replaceChildren(form);
    name.focus();
  }

  function workflowStore() {
    return app.extensionManager?.workflow;
  }

  function currentRows() {
    return workflowStore()?.openWorkflows ?? [];
  }

  function groupOf(workflow) {
    const group = isSaved(workflow) ? layout.assignments[workflow.path] : draftAssignments.get(workflow);
    return layout.groups.some(item => item.id === group) ? group : null;
  }

  function move(workflow, group, before) {
    if (!currentRows().includes(workflow)) throw new Error("That workflow is no longer open.");
    if (!isSaved(workflow)) {
      draftAssignments.set(workflow, group);
      render(true);
      message("Draft grouped for this session. Assign it again after saving to include it in backups.");
      return;
    }
    edit(next => {
      next.order = [...new Set([...next.order, ...currentRows().filter(isSaved).map(row => row.path)])];
      organize(next, workflow.path, group, before && isSaved(before) ? before.path : undefined);
    });
    message("");
  }

  function dropTarget(element, group, before) {
    element.addEventListener("dragover", event => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      element.classList.add("drop");
    });
    element.addEventListener("dragleave", event => {
      if (!element.contains(event.relatedTarget)) element.classList.remove("drop");
    });
    element.addEventListener("drop", event => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      element.classList.remove("drop");
      try {
        move(dragged, group, before);
      } catch (error) {
        message(error.message, true);
      }
      dragged = undefined;
      render(true);
    });
  }

  function workflowRow(workflow, active, group) {
    const row = node("div", "workflow");
    row.classList.toggle("active", active);
    const open = button(workflow.filename || workflow.path, () => {
      selectNativeTab(workflowStore(), workflow, document);
      message("");
    }, "open");
    open.title = workflow.path;
    if (active) open.setAttribute("aria-current", "true");
    if (workflow.isModified || !isSaved(workflow)) {
      const dirty = node("span", "dirty", "•");
      dirty.title = "Unsaved changes or draft";
      open.prepend(dirty);
    }
    open.draggable = true;
    open.addEventListener("dragstart", event => {
      dragged = workflow;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", workflow.filename || "Workflow");
    });
    open.addEventListener("dragend", () => {
      dragged = undefined;
      render(true);
    });
    const select = node("select", "move");
    select.setAttribute("aria-label", `Move ${workflow.filename || workflow.path} to group`);
    const destinations = [{ id: "", name: "Ungrouped" }, ...layout.groups];
    for (const destination of destinations) {
      const option = node("option", "", destination.name);
      option.value = destination.id;
      select.append(option);
    }
    select.value = group ?? "";
    select.addEventListener("change", () => {
      try {
        move(workflow, select.value || null);
      } catch (error) {
        select.value = group ?? "";
        message(error.message, true);
      }
    });
    row.append(open, select);
    dropTarget(row, group, workflow);
    return row;
  }

  function render(force = false) {
    const store = workflowStore();
    const rows = currentRows();
    const active = store?.activeWorkflow?.path;
    const current = JSON.stringify([active, rows.map(row =>
      [row.path, row.filename, row.instanceId, row.isModified, row.isPersisted])]);
    if (!force && (dragged || current === signature)) return;
    signature = current;
    count.textContent = `${rows.length} open`;
    restore.disabled = !layout.snapshot.length;
    const filter = search.value.trim().toLowerCase();
    const buckets = new Map();
    const ordered = new Map(layout.order.map((path, index) => [path, index]));
    const rank = row => isSaved(row) ? ordered.get(row.path) ?? Infinity : Infinity;
    for (const row of [...rows].sort((a, b) => rank(a) - rank(b))) {
      if (filter && !`${row.filename} ${row.path}`.toLowerCase().includes(filter)) continue;
      const group = groupOf(row);
      if (!buckets.has(group)) buckets.set(group, []);
      buckets.get(group).push(row);
    }
    const children = new Map();
    for (const group of layout.groups) {
      if (!children.has(group.parentId)) children.set(group.parentId, []);
      children.get(group.parentId).push(group);
    }
    const groups = document.createDocumentFragment();

    function renderGroup(group) {
      const id = group?.id ?? null;
      const items = buckets.get(id) ?? [];
      const nested = group ? (children.get(id) ?? []).map(renderGroup).filter(Boolean) : [];
      if (filter && !items.length && !nested.length) return null;
      const section = node("section", "group");
      if (group) section.style.setProperty("--group", group.color);
      const heading = node("div", "group-heading");
      if (group) {
        const collapsed = group.collapsed && !filter;
        const toggle = button(`${collapsed ? "▸" : "▾"} ${group.name}`, () => {
          edit(next => { next.groups.find(item => item.id === id).collapsed = !group.collapsed; });
          [...list.querySelectorAll(".group-toggle")].find(item => item.dataset.group === id)?.focus();
        }, "group-toggle");
        toggle.dataset.group = id;
        toggle.setAttribute("aria-expanded", String(!collapsed));
        heading.append(toggle);
        const settings = button("Edit", () => editGroup(group), "small");
        settings.setAttribute("aria-label", `Edit group ${group.name}`);
        heading.append(node("span", "group-count", String(items.length)), settings);
        if (!collapsed) {
          const body = node("div", "group-items");
          body.append(...items.map(row => workflowRow(row, row.path === active, id)), ...nested);
          section.append(heading, body);
        } else section.append(heading);
      } else {
        heading.append(node("h3", "", "Ungrouped"));
        section.append(heading, ...items.map(row => workflowRow(row, row.path === active, null)));
      }
      dropTarget(heading, id);
      return section;
    }

    // Root groups are siblings of the ungrouped list.
    for (const group of children.get(null) ?? []) {
      const rendered = renderGroup(group);
      if (rendered) groups.append(rendered);
    }
    const ungrouped = renderGroup(null);
    if (ungrouped) groups.append(ungrouped);
    if (!buckets.size) {
      const empty = !Array.isArray(store?.openWorkflows)
        ? "ComfyUI’s workflow list is unavailable."
        : filter ? "No open workflows match." : "Open a workflow to see it here.";
      groups.prepend(node("p", "empty", empty));
    }
    list.replaceChildren(groups);
  }

  function onStorage(event) {
    if (event.key !== key && event.key !== null) return;
    editor.replaceChildren();
    load();
    render(true);
  }

  load();
  render();
  const timer = setInterval(render, 300);
  window.addEventListener("storage", onStorage);
  return () => {
    disposed = true;
    window.removeEventListener("storage", onStorage);
    clearInterval(timer);
    host.remove();
  };
}

function node(tag, className = "", text = "") {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text) result.textContent = text;
  return result;
}

function download(json) {
  const href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "cafeava-workflow-layout.json";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
