# 分步人工引导

当一步操作必须由人完成时，只说一句「请完成」通常不够：用户不知道该点哪里，
复杂流程还容易漏步。`handoff.steps` 让聊天窗显示进度，
页面上的光圈按当前步骤移动；不能注册成动作的输入框用 `v-guide-target` 标出来。

```bash
cp .env.example .env.local                # 填 VITE_AGENT_*，或改走 @plingjs/server 网关
pnpm --filter @plingjs/case-040-vue-guided-handoff dev
pnpm --filter @plingjs/case-040-vue-guided-handoff test
```

打开 `/demo/` 后可以这样试：

- 「上传附件」：第 1 步圈上传按钮；选完文件点「下一步」，第 2 步圈文件名；最后点「我已完成」。
- 「导出待办」：第 1 步圈验证码输入框，输入 `7K3P`；第 2 步圈「确认导出」；最后验收导出结果。
- 不选文件直接完成：`expect` 不成立，返回 `HANDOFF_FAILED`，不会假成功。

接入只在业务声明里多了 `handoff.steps`，以及给纯展示目标加 `v-guide-target`：

```ts
handoff: {
  reason: "请按两步完成附件上传",
  steps: [
    { text: "点击高亮的上传按钮，选择文件", highlight: "upload_attachment" },
    { text: "确认文件名无误", highlight: "attachment_name" },
  ],
  expect: { desc: "附件已经选好", check: () => attachment.value !== null },
}
```

```vue
<span v-if="attachment" v-guide-target="'attachment_name'">{{ attachment.name }}</span>
```

`v-guide-target` 只负责被高亮：不产生动作、不进快照、不扩大 agent 的操作权限。

完整教程见 `docs/TUTORIAL.md`；对外文档见 `website/vue/confirmation-and-human-handoff.md` 与
`website/concepts/approval-and-human-handoff.md`。
