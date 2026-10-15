# archive · 框架演进的历史快照（001–007）

这些文件夹是 **pageelf 框架在收敛进 `packages/` 之前的逐版快照**，每个都自带一份当时的框架代码（`src/core`、`src/tool`、`src/adapters`）。

- **它们是证据，不是活代码**：用来复现「哪一版得出了什么结论」，不要在这里继续开发。
- 每个快照的框架代码是**冻结的**，不会跟随 `packages/` 演进（这正是快照的意义）。
- 它们仍然在 pnpm workspace 里，所以 `pnpm --filter @pageelf/case-00X test` 依旧可跑。
- 每一版都有教程：`docs/TUTORIAL.md`；索引见仓库根 `docs/INDEX.md`。

当前活跃的开发面是 `packages/`（框架）+ `cases/`（业务）。

> **这里不会删东西。** 001–007 是逐年积累的实验证据，收敛时只是「从 `cases/` 移到 `archive/`」，
> 文件本身一个没少（含各自的 `src/core`、`src/tool`、`src/adapters`、`docs/TUTORIAL.md`）。
> 需要时随时可以整体挪回 `cases/`。
