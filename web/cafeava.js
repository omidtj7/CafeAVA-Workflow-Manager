import { app } from "../../scripts/app.js";
import { mountPanel } from "./panel.mjs";

app.registerExtension({
  name: "CafeAVA.WorkflowManager",
  setup() {
    let teardown;
    app.extensionManager.registerSidebarTab({
      id: "cafeava-workflow-manager",
      icon: "icon-[lucide--layers]",
      title: "CafeAVA Workflows",
      tooltip: "CafeAVA Workflows",
      type: "custom",
      render(container) {
        teardown?.();
        teardown = mountPanel(container, app);
      },
      destroy() {
        teardown?.();
        teardown = undefined;
      },
    });
  },
});
