import "./styles.css";
import { createTodoApp } from "../src/TodoApp";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("找不到 #app");

createTodoApp(root);
