# Crest 2 for Herdr

A [Herdr](https://herdr.dev) space: the `crest-2` layout and the mods it needs. Its own mod, `crest-2`, bundles the tab bar, an Inbox button, a review-pane toggle and a code-review pane that splits in beside your terminal. Every changed file is stacked in one scrolling view (unified or split, syntax colors, changed words marked), comments on lines go straight to the agent in your space, and pull-request reviews open in their own worktree and tab: GitHub's threads on their lines, reply, resolve, pending comments, and Comment / Approve / Request changes. An Inbox lists, across all of GitHub, the PRs waiting for your review and the unresolved comments on yours.

![Review pane](preview.png)

## Contents

| Path | What |
|---|---|
| `layouts/crest-2.json` | the layout |
| `mods/crest-2/` | tab bar, Inbox, review-pane button and review pane in one mod |
| `mods/files`, `peek`, `sheet-pane`, `sheet-side` | Herdr's shipped mods, as this layout was built against them |
| `keys.json` | `cmd-shift-g` → `crest-2.toggle` |
| `skills/` | agent skills |

## Install

Tell your Herdr agent:

> Add the layout from this repo

or point it at this repo. It copies `layouts/crest-2.json` into `~/.config/herdr-app/layouts/` and each folder in `mods/` into `~/.config/herdr-app/mods/` (the four shipped mods only if your Herdr lacks them, or renamed if yours differ), adds `cmd-shift-g` from `keys.json` (asking first if you use that key), then runs `layout.switch {name: "crest-2"}`.

`RECIPE.md` is the full brief: what it looks like, how it behaves, and how it's built.

## Needs

- `git` on the machine the repo is on.
- For pull requests, GitHub's [`gh`](https://cli.github.com) signed in there.

## What it runs

The `crest-2` mod runs `git`, `gh`, `sh` and `awk` in your repos (on other machines through Herdr), writes a worktree per reviewed PR under `~/.herdr/worktrees` (or your `worktrees.directory`), and types into your agents' terminals only when you press **Send to agent**. Reviews, replies and resolves go to GitHub only when you press their buttons.

## Credits

The diff list, colors and base-branch guess started from [herdr-gitview](https://github.com/ChmaraX/herdr-gitview) by Adam Chmara (MIT). Icons from [Lucide](https://lucide.dev). MIT licensed; see `LICENSE`.
