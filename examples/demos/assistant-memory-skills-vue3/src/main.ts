import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import "@plingjs/vue/style.css";
import ProfileMemoryDemo from "./ProfileMemoryDemo.vue";
import { copyFor, quickPrompts, resolveDemoLocale } from "../../../shared/assistant-preferences/copy";
import "../../../shared/assistant-preferences/styles.css";

const locale = resolveDemoLocale();
const copy = copyFor(locale);
const pling = createPling({
  ui: { locale: locale === "zh" ? "zh-CN" : "en-US" },
  agent: {
    profileStorageKey: copy.profileStorageKey,
    config: { limits: { maxTurns: 100 } },
  },
  onWarn: (message) => console.warn(message),
});

createApp(ProfileMemoryDemo, { locale, quick: quickPrompts(locale) }).use(pling.plugin).mount("#app");
