import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mount } from "@vue/test-utils";
import { defineComponent } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createExecutor, createPolicy, type ActionView } from "@plingjs/core";
import { createPling as createReactPling, PlingProvider, usePlingRecord, usePlingTool } from "@plingjs/react";
import { createPling as createVuePling } from "@plingjs/vue";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const shapeOf = (action: ActionView) => ({
  id: action.id,
  primitive: action.primitive,
  description: action.description,
  kind: action.kind,
  approval: action.approval,
  params: action.params,
  fidelity: action.fidelity,
  source: action.source,
});

async function renderReact(disabled: boolean, onClick: () => void) {
  const pling = createReactPling({ onWarn: () => {} });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  function App() {
    const save = usePlingTool<HTMLButtonElement>({ id: "save", desc: "保存订单", kind: "write" });
    return <button ref={save} disabled={disabled} onClick={onClick}>保存</button>;
  }
  await act(async () => root!.render(<PlingProvider pling={pling}><App /></PlingProvider>));
  return pling;
}

function renderVue(disabled: boolean, onClick: () => void) {
  const pling = createVuePling({ onWarn: () => {} });
  const wrapper = mount(defineComponent({
    props: { disabled: Boolean, onClick: Function },
    template: `<button v-tool="{ id: 'save', desc: '保存订单', kind: 'write' }" :disabled="disabled" @click="onClick">保存</button>`,
  }), {
    props: { disabled, onClick },
    attachTo: document.body,
    global: { plugins: [pling.plugin] },
  });
  return { pling, wrapper };
}

describe("React / Vue 一致性契约", () => {
  it("同一份动作声明得到同一份描述、参数与确认策略", async () => {
    const react = await renderReact(false, vi.fn());
    const { pling: vue, wrapper } = renderVue(false, vi.fn());
    expect(shapeOf(react.registry.snapshot().actions[0]!)).toEqual(shapeOf(vue.registry.snapshot().actions[0]!));
    wrapper.unmount();
  });

  it("同一个动作在两端都通过执行流水线，未知动作都返回 ACTION_NOT_FOUND", async () => {
    const reactClick = vi.fn();
    const vueClick = vi.fn();
    const react = await renderReact(false, reactClick);
    const { pling: vue, wrapper } = renderVue(false, vueClick);
    const run = (registry: typeof react.registry, id: string) =>
      createExecutor({ registry, policy: createPolicy(null) }).execute(id, "{}");

    await expect(run(react.registry, "save")).resolves.toMatchObject({ result: { ok: true } });
    await expect(run(vue.registry, "save")).resolves.toMatchObject({ result: { ok: true } });
    expect(reactClick).toHaveBeenCalledOnce();
    expect(vueClick).toHaveBeenCalledOnce();
    await expect(run(react.registry, "nope")).resolves.toMatchObject({ error: { code: "ACTION_NOT_FOUND" } });
    await expect(run(vue.registry, "nope")).resolves.toMatchObject({ error: { code: "ACTION_NOT_FOUND" } });
    wrapper.unmount();
  });

  it("disabled 在两端都不可用、不进动作清单", async () => {
    const react = await renderReact(true, vi.fn());
    const { pling: vue, wrapper } = renderVue(true, vi.fn());
    expect(react.registry.snapshot().actions).toHaveLength(0);
    expect(vue.registry.snapshot().actions).toHaveLength(0);
    wrapper.unmount();
  });

  it("同一份 DOM 结构在 React / Vue 上派生出同一组动作", async () => {
    const reactHost = document.createElement("div");
    document.body.append(reactHost);
    const react = createReactPling({ derive: { root: reactHost }, onWarn: () => {} });
    root = createRoot(reactHost);
    function ReactRows() {
      const row = usePlingRecord({ id: "t1", text: "买牛奶", done: false });
      return <ul><li ref={row}><button>删除</button><button>标记完成</button></li></ul>;
    }
    await act(async () => root!.render(<PlingProvider pling={react}><ReactRows /></PlingProvider>));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    const vue = createVuePling({ derive: true, onWarn: () => {} });
    const wrapper = mount(defineComponent({
      template: `<ul><li v-record="{ id: 't1', text: '买牛奶', done: false }"><button>删除</button><button>标记完成</button></li></ul>`,
    }), {
      attachTo: document.body,
      global: { plugins: [vue.plugin] },
    });

    const derivedOf = (registry: typeof react.registry) => Object.fromEntries(
      registry.snapshot().actions
        .filter((action) => action.source === "derived")
        .map((action) => [action.id, shapeOf(action)]),
    );
    expect(react.derived()!.ids()).toEqual(["remove@t1", "complete@t1"]);
    expect(vue.derived()!.ids()).toEqual(["remove@t1", "complete@t1"]);
    expect(derivedOf(react.registry)).toEqual(derivedOf(vue.registry));

    wrapper.unmount();
  });
});
