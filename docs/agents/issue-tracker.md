# Issue tracker: Beads (bd)

Issues and specs for this repo are tracked with **bd (beads)**, a local Dolt-backed tracker. Do not use GitHub Issues, TodoWrite, or markdown TODO lists. Run `bd prime` for the full command reference.

## When a skill says "publish to the issue tracker"

Create a bead:

```bash
bd create --title="..." --description="..." --type=task|bug|feature --priority=2
```

- Priority is 0-4 (0 = critical, 2 = medium, 4 = backlog), not words.
- Use `--parent=<id>` for children of an epic/task, and `--acceptance="..."` / `--design="..."` for criteria and decisions.
- Express ordering with `bd dep add <issue> <depends-on>`.
- Never use `bd edit` (opens an interactive editor); use `bd update <id> --title/--description/--notes/--design`.

## When a skill says "fetch the relevant ticket"

`bd show <id>`. Find work with `bd ready`, `bd list --status=open`, or `bd search <query>`.

## Working a ticket

- Claim: `bd update <id> --claim`
- Finish: `bd close <id> [--reason="..."]`
- Blocked view: `bd blocked`

## Git / sync

Conservative by default: do not commit, push, or run `bd dolt push` unless the user explicitly asks.
