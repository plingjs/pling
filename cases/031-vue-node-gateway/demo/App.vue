<script setup lang="ts">
/**
 * 案例 031：薄 Node 网关。
 *
 * 业务页面只做原来的业务：列表页打开详情、详情页改状态、返回列表。
 * 模型请求固定走同源 `/api/llm/v1`：Vite dev server 把它转给 5192 的 @plingjs/server 网关，
 * 网关再带着服务端密钥访问模型。浏览器里没有密钥。
 * 模型因此知道「我现在在订单详情页，参数是 SO-1002」，而不是只有一张扁平的动作清单。
 */
import { computed, onMounted, ref } from "vue";
import { RouterView, useRoute } from "vue-router";
import { AgentDock, usePling } from "@plingjs/vue";
import { createScriptedLlm } from "./scripted-llm";

const pi = usePling();
const route = useRoute();
const authenticated = ref(false);
const authLoading = ref(true);
const username = ref("");
const demoPassword = ref("123456");
const password = ref("");
const loginPending = ref(false);
const loginError = ref("");
const logoutError = ref("");
const env = import.meta.env as Record<string, string | undefined>;
const injected = Boolean(pi.agent?.llm);
const scripted = !injected && env.VITE_AGENT_SCRIPTED === "1" ? createScriptedLlm() : undefined;

const QUICK = ["打开 SO-1002 的详情，把状态改为已发货，再返回列表", "查看 SO-1003 的详情"];

const currentPage = computed(() => `${String(route.name ?? "unknown")} · ${route.path}`);

async function refreshSession(): Promise<void> {
  try {
    const response = await fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" });
    const result = (await response.json()) as { authenticated?: boolean; username?: string; password?: string };
    if (typeof result.username === "string") username.value = result.username;
    if (typeof result.password === "string") demoPassword.value = result.password;
    authenticated.value = response.ok && result.authenticated === true;
  } catch {
    authenticated.value = false;
  } finally {
    authLoading.value = false;
  }
}

async function signIn(): Promise<void> {
  if (loginPending.value) return;
  loginPending.value = true;
  loginError.value = "";
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: username.value, password: password.value }),
    });
    const result = (await response.json().catch(() => ({}))) as { message?: string };
    if (!response.ok) {
      loginError.value = result.message ?? (response.status === 429 ? "登录尝试过多，请稍后再试" : "登录失败");
      return;
    }
    password.value = "";
    await refreshSession();
  } catch {
    loginError.value = "登录服务连接失败，请检查网关是否启动。";
  } finally {
    loginPending.value = false;
  }
}

async function signOut(): Promise<void> {
  logoutError.value = "";
  try {
    const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    if (!response.ok) throw new Error("logout failed");
    authenticated.value = false;
  } catch {
    logoutError.value = "退出登录失败，请检查网关连接。";
  }
}

onMounted(() => void refreshSession());
</script>

<template>
  <main class="page">
    <p v-if="authLoading" class="auth-message" aria-live="polite">正在检查登录状态…</p>
    <section v-else-if="!authenticated" class="login" data-pling-ui>
      <h1>登录订单演示</h1>
      <p>演示账号：用户名 <code>{{ username || "demo" }}</code>，密码 <code>{{ demoPassword }}</code></p>
      <p>此账号只用于本地演示。登录后才会显示订单页面和助手。</p>
      <form @submit.prevent="signIn">
        <label>
          用户名
          <input v-model="username" autocomplete="username" required />
        </label>
        <label>
          密码
          <input v-model="password" type="password" autocomplete="current-password" required />
        </label>
        <p v-if="loginError" class="login-error" role="alert">{{ loginError }}</p>
        <button type="submit" :disabled="loginPending">{{ loginPending ? "正在登录…" : "登录" }}</button>
      </form>
    </section>
    <template v-else>
      <header class="authbar">
        <span>已通过登录鉴权</span>
        <button type="button" @click="signOut">退出登录</button>
        <span v-if="logoutError" class="logout-error" role="alert">{{ logoutError }}</span>
      </header>
      <RouterView />
      <p class="page__note">
        模型请求：<code>/api/llm/v1</code> → <code>@plingjs/server</code> 网关（5192）→ 模型服务。
        浏览器只持有 HttpOnly 会话 Cookie，不持有上游密钥。当前页面：<code>{{ currentPage }}</code>。
      </p>
      <AgentDock title="订单助手" :quick="QUICK" v-bind="scripted ? { llm: scripted } : {}" />
    </template>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #0f172a;
}
.page {
  max-width: 780px;
  margin: 0 auto;
  padding: 40px 20px 110px;
}
.page__note {
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
  text-align: center;
}
.page__note code {
  color: #64748b;
}
.login {
  max-width: 380px;
  margin: 12vh auto 0;
  padding: 28px;
  border: 1px solid #dbeafe;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 14px 38px rgb(15 23 42 / 7%);
}
.login h1 {
  margin: 0 0 8px;
  font-size: 21px;
}
.login > p {
  color: #64748b;
  font-size: 14px;
  line-height: 1.6;
}
.login form,
.login label {
  display: grid;
  gap: 8px;
}
.login form {
  gap: 16px;
  margin-top: 22px;
}
.login input {
  box-sizing: border-box;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font: inherit;
}
.login button,
.authbar button {
  padding: 9px 14px;
  border: 0;
  border-radius: 8px;
  background: #2563eb;
  color: white;
  font: inherit;
  cursor: pointer;
}
.login button:disabled {
  opacity: 0.65;
  cursor: wait;
}
.login-error {
  margin: 0;
  color: #b91c1c;
  font-size: 13px;
}
.auth-message {
  margin: 20vh auto;
  color: #64748b;
  text-align: center;
}
.authbar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  color: #64748b;
  font-size: 12px;
}
.authbar button {
  padding: 6px 10px;
  font-size: 12px;
}
.logout-error {
  color: #b91c1c;
}
</style>
