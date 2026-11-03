import { createApp } from "vue";
import App from "./App.vue";
import { createPling } from "@plingjs/vue";

const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

const app = createApp(App);
app.use(pi.plugin);
app.mount("#app");
