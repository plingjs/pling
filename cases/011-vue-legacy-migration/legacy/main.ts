import { createApp } from "vue";
import { createPinia } from "pinia";
import OrderWorkspace from "./components/OrderWorkspace.vue";

const app = createApp(OrderWorkspace);
app.use(createPinia());
app.mount("#app");
