import { createApp } from "vue";
import App from "./App.vue";
import { createRegistry } from "@plingjs/core";
import { createPling } from "@plingjs/vue";

/**
 * 行数据上限调到 60 —— 这个演示页面一共 42 行。
 *
 * 为什么这件事和「复合动作」有关：框架给整条流程取**一份**变更证据（执行前后各一份快照），
 * 而默认只把列表的**前 30 行**放进快照（016 的行预算）。SO-1002 按金额排在 41 位 ——
 * 不放进来，那句「执行前后没有观察到变化」就会出现在一条**确实成功了**的流程回执里
 * （框架说得没错，它只是看不见）。想让证据覆盖全表，就让这些行进快照。
 */
const pi = createPling(createRegistry({ recordLimits: { maxRecords: 60 } }), {
  agent: { config: { limits: { maxTurns: 100 } } },
});

const app = createApp(App);
app.use(pi.plugin);
app.mount("#app");
