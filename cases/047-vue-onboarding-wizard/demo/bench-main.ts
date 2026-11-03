import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import BenchApp from "./BenchApp.vue";

// DOM arm 不读取 registry、v-tool 或 v-record；注册表存在只是因为挂载的是同一份业务组件。
const pi = createPling({
  onWarn: () => {},
  agent: { config: { limits: { maxTurns: 100 } } },
});

createApp(BenchApp).use(pi.plugin).mount("#app");
