import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import BenchApp from "./BenchApp.vue";

// DOM arm 只使用页面的可见文本 / 可访问性语义。注册表仍然存在，因为业务组件是同一份；
// 但 DOM harness 不读取它，也不通过 pi 执行任何动作。
const pi = createPling({
  ui: { locale: "zh-CN" },
  onWarn: () => {},
  agent: { config: { limits: { maxTurns: 100 } } },
});

createApp(BenchApp).use(pi.plugin).mount("#app");
