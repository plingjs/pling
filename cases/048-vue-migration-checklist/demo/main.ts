import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

// 仓库内案例通过 workspace 直接消费 @plingjs/vue 源码，SFC 样式由 Vite 自动注入。
// 安装 npm 发布包的项目仍按教程引入一次 "@plingjs/vue/style.css"。
const pling = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createApp(App).use(pling.plugin).mount("#app");
