# 敏感数据与脱敏边界

模型知道「这里有手机号 / 证件号」，但上下文里**从来没有出现过真值**。

```bash
pnpm --filter @plingjs/case-036-vue-order-sensitive dev    # 打开 /demo/
pnpm --filter @plingjs/case-036-vue-order-sensitive test
```

打开 `/demo/`：

- 右上角控制台「模型看到的行数据」里，手机 / 证件都是 `{{p:…}}`；聊天里对用户显示真值；
- 点「给列表第一位客户打电话」：模型把代号原样填进 `phone`，业务函数拿到真号码并拨号；
- 人点同一行的「打电话」按钮走同一条业务路径（用的是页面里的真值）。

写法只有一处：行数据里 `sensitive(order.phone, "token")`。详见 `docs/TUTORIAL.md`。
