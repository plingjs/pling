import * as React from "react";
import * as ReactDOM from "react-dom";
import { createPling, PlingProvider } from "@plingjs/react/legacy";
import { App } from "./App";
import { copyFor, quickPrompts, resolveDemoLocale } from "../../../shared/assistant-preferences/copy";
import "../../../shared/assistant-preferences/styles.css";

const locale = resolveDemoLocale();
const copy = copyFor(locale);
const pling = createPling({
  ui: { locale: locale === "zh" ? "zh-CN" : "en-US" },
  agent: {
    profileStorageKey: copy.profileStorageKey.replace("example-support", "example-support-react16"),
    config: { limits: { maxTurns: 100 } },
  },
  onWarn: (message) => console.warn(message),
});

const host = document.getElementById("app");
if (!host) throw new Error("Missing #app mount point");

ReactDOM.render(
  <PlingProvider pling={pling}>
    <App locale={locale} quick={quickPrompts(locale)} />
  </PlingProvider>,
  host,
);
