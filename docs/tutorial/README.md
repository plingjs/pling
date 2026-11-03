# Pling 教程工作区

> 更新：2026-10-28
> 目录契约：[`content/TUTORIAL-OUTLINE.md`](../../content/TUTORIAL-OUTLINE.md)（v1.12）
> 正文工作区：[`content/tutorial/`](../../content/tutorial/)
> 上游蓝图：[`docs/TUTORIAL-BLUEPRINT.md`](../TUTORIAL-BLUEPRINT.md)
> 公开文档：[`website/`](../../website/)

这个目录只保留逐章评审卡与早期评审记录。可发布正文和双语源稿已经迁到
`content/tutorial/`，章节状态由 `content/TUTORIAL-OUTLINE.md` 与正文 frontmatter
共同约束。

## 当前范围

| 项目 | 数量 |
| --- | ---: |
| 内容台账单元 | 170 |
| 英文／中文正文对 | 166 |
| 由站点生成的双语项目页 | 4 |
| 已绑定可运行夹具的章节 | 65 |
| 业务与系统案例 | 71 |

当前有 15 个单元为 `reviewed`，其余 155 个为 `drafted`。`drafted` 表示正文、双语结构和
示例已经存在，但不表示作者已经完成事实评审。不要在未经人工评审时把页面改成
`reviewed`，也不要因为页面已经出现在本地预览中而把它当成稳定 API 承诺。

## 目录约定

每个非 SITE 单元必须有一对文件：

```text
content/tutorial/<ID>-<slug>.en.md
content/tutorial/<ID>-<slug>.zh.md
```

英文是事实来源；中文必须保持标题层级、代码围栏、表格结构和事实一致。代码、API 名、
协议字段、错误码不翻译。正文 frontmatter 至少声明：

```yaml
---
id: C-03
title: What the agent can see
locale: en
source_locale: en
translation_status: source
status: reviewed
---
```

中文文件的 `locale` 为 `zh`，`source_locale` 仍为 `en`，`translation_status` 使用
`draft`、`reviewed` 或 `published`。

## 工作流程

1. 先改 `content/TUTORIAL-OUTLINE.md`，再改正文。章节 ID、路由、可见性与状态只以目录为准。
2. 有可运行代码的章节绑定 `examples/tutorials/` 中的一个夹具，并在夹具的 registry 条目中
   声明英文和中文正文路径及文档标记。
3. 业务能力需要独立证据时，在 `cases/` 建立案例；案例仍遵守“框架只在 `packages/`”的边界。
4. 修改后运行 `pnpm docs:check`。需要验证发布路径时，再运行对应章节的
   `pnpm tutorial:check <id>`。
5. 只有作者明确通过的章节才改为 `reviewed`；全部校验通过但不代表作者评审完成。

## 评审卡

`reviews/` 中的文件记录特定章节在评审时需要确认的问题与变更历史。评审卡不是第二份正文，
也不会决定公开路由。新章节如需结构化评审，可以沿用现有模板；没有评审卡不阻断正文进入
草稿状态，但不应把该章节标为 `reviewed`。

运行全量文档与边界检查：

```bash
pnpm docs:check
pnpm check
```

生成并预览公开文档站：

```bash
pnpm --filter @plingjs/website build
pnpm --filter @plingjs/website preview
```
