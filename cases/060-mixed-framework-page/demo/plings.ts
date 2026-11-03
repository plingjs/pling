import { createPling as createReactPling } from "@plingjs/react";
import { createPling as createVanillaPling, createPlingPage } from "@plingjs/vanilla";
import { createPling as createVuePling } from "@plingjs/vue";

const onWarn = (message: string): void => console.warn(message);

/**
 * 一个页面，一份 registry、一套可见性判定。
 * 三个适配器各自负责声明与生命周期，问答入口只挂一次。
 */
export const page = createPlingPage();

export const vuePling = createVuePling({
  shared: page,
  presence: false,
  onWarn,
});

export const reactPling = createReactPling({
  shared: page,
  presence: false,
  onWarn,
});

export const vanillaPling = createVanillaPling({
  shared: page,
  presence: false,
  onWarn,
  agent: {
    config: {
      limits: { maxTurns: 100 },
      systemPrompt:
        "你是混合页面助手。页面里有 Vue 待办、React 审批、原生 JS 通知三个区域；按区域动作 id 精确操作，不要猜测未声明控件。",
    },
  },
});
