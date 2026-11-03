import { createApp } from "vue";
import App from "./App.vue";
import { createPling } from "@plingjs/vue";
import { resetHistory } from "../src/data/history";

const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });
resetHistory();

const app = createApp(App);
app.use(pi.plugin);
app.mount("#app");
