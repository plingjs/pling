import { ref } from "vue";

/**
 * 演示开关（不是框架能力）：
 * 打开后，下一次在日历里选「日」会抛一次错 —— 用来观察 S6c 的续跑。
 *
 * 之所以放在业务侧：框架不知道「这一次失败是不是可以安全重试」；
 * 是否可重试由**声明方**决定（`steps[].idempotent`）。
 */
export const failNextDayPick = ref(false);
