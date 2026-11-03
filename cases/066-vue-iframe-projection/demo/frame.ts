import { createApp } from "vue";
import { createPling, waitForPlingPageFromParent } from "@plingjs/vue";
import FrameRoot from "../src/FrameRoot.vue";
import "./frame.css";

async function bootstrap(): Promise<void> {
  const page = await waitForPlingPageFromParent({ timeoutMs: 10_000 });
  const onWarn = (message: string): void => console.warn(message);
  const framePling = createPling({
    shared: page,
    namespace: "frame",
    presence: false,
    onWarn,
    agent: { config: { limits: { maxTurns: 100 } } },
  });

  const app = createApp(FrameRoot);
  app.use(framePling.plugin);
  app.mount("#frame-app");

  window.addEventListener("beforeunload", () => {
    app.unmount();
    framePling.destroy();
  }, { once: true });
}

void bootstrap();
