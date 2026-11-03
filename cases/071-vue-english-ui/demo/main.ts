import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";
import "./styles.css";

/**
 * English is the framework default. This case makes the contract visible:
 * - locale: en-US unless the application explicitly asks for another language
 * - theme: light by default, with a small brand token override
 * - classNames: an optional hook for application CSS, not a second theme system
 */
const pi = createPling({
  ui: {
    locale: "en-US",
    theme: {
      mode: "light",
      tokens: { colorPrimary: "#2e9df7", radiusLg: "16px" },
    },
    classNames: { launcher: "demo-brand-launcher" },
  },
  onWarn: () => {},
  agent: { config: { limits: { maxTurns: 100 } } },
});

createApp(App).use(pi.plugin).mount("#app");
