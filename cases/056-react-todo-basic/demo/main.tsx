import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AgentDock, createPling, PlingProvider } from "@plingjs/react";
import { TodoApp } from "../src/TodoApp";
import "../src/styles.css";

// Demo 统一放宽到 100 轮，便于连续完成较长的演示任务；生产默认仍是 10 轮。
const pling = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PlingProvider pling={pling}>
      <TodoApp />
      <AgentDock
        title="Todo 助手"
        quick={["添加一条「写周报」", "删除「给猫买猫粮」", "把「预约牙医」标记完成"]}
      />
    </PlingProvider>
  </StrictMode>,
);
