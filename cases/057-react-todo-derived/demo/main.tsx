import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AgentDock, createPling, PlingProvider } from "@plingjs/react";
import { TodoApp } from "../src/TodoApp";
import "../src/styles.css";

// Demo 统一放宽到 100 轮；derive: true 打开 L1 自动派生。
const pling = createPling({
  derive: true,
  agent: { config: { limits: { maxTurns: 100 } } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PlingProvider pling={pling}>
      <TodoApp />
      <AgentDock
        title="Todo 助手 · L1 派生"
        quick={["添加一条「写周报」", "删除「给猫买猫粮」", "把「预约牙医」标记完成", "清除已完成"]}
      />
    </PlingProvider>
  </StrictMode>,
);
