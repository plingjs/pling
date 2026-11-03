import { createPling as createReactPling } from "@plingjs/react";
import { createPling as createVanillaPling } from "@plingjs/vanilla";
import { createPling as createVuePling, createPlingPage } from "@plingjs/vue";

const onWarn = (message: string): void => console.warn(message);

/**
 * 一个页面运行时，三个动作命名空间。
 *
 * 三个岛都可以在自己的代码里写 `draft` / `submit`，框架分别落成
 * `vue/draft`、`react/draft`、`vanilla/draft`，不会撞 id。
 */
export const page = createPlingPage();

export const vuePling = createVuePling({
  shared: page,
  namespace: "vue",
  presence: false,
  onWarn,
});

export const reactPling = createReactPling({
  shared: page,
  namespace: "react",
  presence: false,
  onWarn,
});

export const vanillaPling = createVanillaPling({
  shared: page,
  namespace: "vanilla",
  presence: false,
  onWarn,
  agent: {
    config: {
      limits: { maxTurns: 100 },
      systemPrompt:
        "你是混合页面助手。Vue、React、原生 JS 三个岛都使用 draft / submit 作为局部动作 id；实际 id 带 vue/、react/、vanilla/ 前缀。按用户说的区域选择完整 id，不要猜测未声明控件。",
    },
  },
});
