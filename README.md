# CafeAVA Workflow Manager

**v0.1.1-preview | MIT License**

A lightweight sidebar for organizing open workflows in ComfyUI Desktop. The preview targets ComfyUI Core 0.47.5 and frontend 1.61.16. It uses the existing ComfyUI extension and workflow APIs plus a small, version-sensitive adapter for selecting a native workflow tab.

## Install in a test copy

1. Open a terminal in the test installation's `ComfyUI/custom_nodes/` directory and run:

   ```bash
   git clone https://github.com/omidtj7/CafeAVA-Workflow-Manager.git
   ```

   Alternatively, download the source ZIP using **Code → Download ZIP** and extract it. Rename the extracted folder to `CafeAVA-Workflow-Manager`. Check that `ComfyUI/custom_nodes/CafeAVA-Workflow-Manager/__init__.py` exists.
2. Restart the test copy of ComfyUI Desktop and open **CafeAVA Workflows** in the sidebar.
3. Open a few saved workflows and a draft. Create a group, move workflows using the group selector or drag them onto a group header, and switch between workflows from the sidebar. Drop onto a workflow row to insert before it. Use **Edit** to rename a group, change its color, or add a subgroup.

The extension requires no extra packages, frontend build, model downloads, or GPU setup. Use a test copy with a separate user directory when you want isolation from the main installation's workflows.

## Upgrade from 0.1.0-preview

Export the existing CafeAVA layout, close the test build, and replace the CafeAVA-Workflow-Manager extension folder with this version. Keep the folder name exactly the same. Restart the test build; the existing layout storage key is unchanged.

## Move your previous layout

Open **Layout & backup** and choose **Read old layout** to read the old extension's `settings.json` in the active ComfyUI user profile. Alternatively, choose **Import JSON** and select a Tab Manager export or copy of `settings.json`. The panel previews the number of groups, assignments, and tab references before replacing the CafeAVA layout. **Previous layout** previews the CafeAVA layout saved before the last import.

CafeAVA imports group names, colors, hierarchy, collapsed states, saved workflow assignments, and tab order. Tab Manager themes and per-tab styling are omitted. In a test installation with a separate user directory, copy the saved workflows you want to test into their matching relative paths, or use its existing workflows.

## Save and restore a session

- **Save open tabs** remembers the saved workflow paths from the current open tabs.
- **Reopen saved tabs** adds matching paths in the background. The active workflow and current open tabs stay in place. Unavailable references are counted in the status.
- **Export layout** downloads a portable JSON backup of the layout and saved-tab references. Keep separate backups of workflow JSON files and draft contents.
- The layout is kept in this browser or Desktop webview for the current ComfyUI address and user. Moving it to a different browser, address, or install requires an export and import.

## Preview limits

The top tab bar remains available and handles closing workflows and saving changes. Drafts can be grouped for the current session. Group saved workflows after saving drafts when you want the assignments included in a backup. The preview checks full-path identifiers, verified indexed triggers, or an unambiguous full filename in the native workflow bar before forwarding a selection. The Layout & backup menu includes Tab diagnostics for troubleshooting without exposing workflow names or file paths. If it cannot verify the matching tab, it shows an error and the native top bar remains usable.

Compatibility was checked against the tagged ComfyUI frontend source. An initial Windows Desktop test on ComfyUI Core 0.47.5 recognized 109 open workflows and successfully switched between several of them. Other versions and broader real-session behavior have not yet been verified.

## Testing

From the repository root, with Node.js installed:

```bash
node --test tests/preview.test.mjs
```

The tests cover layout migration, validation, path matching (including duplicate names and 109 simulated tabs), group operations, and mocked sidebar behavior. They do not substitute for live ComfyUI tests.

## Feedback

Please report issues with your ComfyUI and frontend versions, reproduction steps, and the output of **Layout & backup → Tab diagnostics**. Avoid sharing private workflow names, paths, settings, or workflow files unless necessary.

## License

MIT. See [LICENSE](LICENSE).

## References

- [ComfyUI sidebar API](https://docs.comfy.org/custom-nodes/js/javascript_sidebar_tabs)
- [RedysDump ComfyUI Tab Manager](https://github.com/RedysDump/ComfyUI-Tab-Manager) for its layout format and migration behavior
