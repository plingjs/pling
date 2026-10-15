import { createApp } from "vue";
import App from "./App.vue";
import { createPageelf } from "@pageelf/vue";

const pageelf = createPageelf();

const app = createApp(App);
app.use(pageelf.plugin);
app.mount("#app");
