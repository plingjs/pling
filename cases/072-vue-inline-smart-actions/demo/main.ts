import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";
import "./styles.css";

const pling = createPling({
  ui: { locale: "en-US" },
  onWarn: (message) => console.warn(message),
  agent: { config: { limits: { maxTurns: 100 } } },
});

createApp(App).use(pling.plugin).mount("#app");
