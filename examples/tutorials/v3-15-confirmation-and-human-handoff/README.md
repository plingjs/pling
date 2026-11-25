# V3-15 · Confirmation and human handoff

This fixture puts three different controls on one workspace page:

- `save_workspace_name` is a write action that asks before execution (`confirm: true`); the user can approve once or grant a session-scoped shortcut for the same action shape;
- `archive_workspace` is dangerous and asks every time, even though it also declares `confirm: true`;
- `reset_workspace` is dangerous and asks every time (`confirm: "always"`);
- `publish_changes` must be completed by a person, so it uses `handoff` instead of simulating the click.

The verification code is intentionally a fixed demo value displayed on the page. Never put a real one-time code or secret in an action description or handoff instruction.

From the repository root:

```bash
pnpm tutorial:dev v3-15
```

The example runs on port `5228` after installing local framework tarballs. Run deterministic checks with:

```bash
pnpm tutorial:check v3-15
```
