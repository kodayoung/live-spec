# Using the panel

[한국어](../usage.md) | **English**

You need two terminals.

```bash
# Terminal 1 - in the front-end repository
pnpm dev

# Terminal 2 - in the live-spec folder
npm run dev
```

Open **`http://localhost:4000`** in the browser and use the app as you normally would, logging in the usual way. UI labels are Korean; the English equivalents are in the [glossary](glossary.md).

## On the screen

There are only two buttons, at the bottom right: **코멘트 달기** (add comment) and **화면정의서** (screen spec; when you are viewing a plan it reads **바뀐 곳 N**, "N changed places", and on screens the plan does not touch it reads a dimmed **바뀐 곳 없음**, "nothing changed"). There are no shortcuts to memorise.

| | |
|---|---|
| Closed | The product screen as it is. When you are viewing a plan, a dashed outline and a numbered pin mark every place the plan changes, and a blue speech bubble (icon and count) marks places with unresolved comments. The outline sits slightly away from the element and the pin on its outer corner, so neither covers the element. Pins of elements scrolled out of view hide and come back when the element returns. Clicking a pin or bubble opens the panel at that item |
| Panel open | The panel stands on the right and the page narrows by the same width. **Only items visible on the current screen** are listed. Opening a detail panel or dialog in the app switches the list to that panel's items, and closing it switches back. The page description comes first, then the items, numbered the same as the pins on the page |
| Screens the plan does not touch | While viewing a plan, on a screen it does not touch, no pins are drawn and the button reads **바뀐 곳 없음**. The panel shows the list of screens the plan does change as links and collapses the develop items, so nobody studies a screen thinking it changed. When you are viewing develop (the current product), every screen shows the spec numbers |
| Using the app | You can click and type in the page with the panel open: open a detail panel, tick boxes, and read the explanation beside it |
| Clicking a panel item | The element is scrolled to the centre and outlined in green. Expand an item to see comments and history. **이 자리에 코멘트** ("comment here") or a comment's **답글** (reply) opens the composer on that spot of the page |
| **코멘트** (comments) tab | All comments on this screen in one list (unresolved first, resolved folded away). The search box at the top filters by text, author, or item name. Clicking an item name above a card jumps to that item in the spec |
| Revision history | When viewing a plan, folded at the top of the spec tab. It shows the date of the last revision and the baseline (the date of the develop commit the demo branch was based on); expanded, it lists what changed by date, newest first. The content is read from the table in the plan's `decisions.md` (kept in the planning-docs repository, referenced by `decisions:` in `plans.yaml`); the baseline is read from the branch itself. Reversed decisions (`~~…~~`) show struck through |
| **확인 순서** (check order) tab | Appears when the plan's spec folder has a check-order file. A per-screen checklist with only the current screen's group expanded. Ticks are remembered in the viewer's browser |
| **고치기** (edit) | Visible only in the tool (`npm run dev`), not on share links. Expand a plan item and you will find **화면정의서 고치기** (edit screen spec); the screen heading, check-order steps, and the "before you start" note have **고치기** too. Type in the box and press **저장** (save, or Ctrl+Enter) and it is written straight to the branch's `docs/화면정의서/*.yaml`. The tool normalises comments, ordering, and quotes. List fields (development checks, things to look at) take one entry per line; emptying a field deletes it. Creating or removing items and steps is done in the YAML. Committing is up to you |

## Comments

| | |
|---|---|
| Turning on **코멘트 달기** | The cursor becomes a crosshair and a blue strip appears at the top centre. Click an element or drag a region and a composer opens on that spot. Elements that are not in the spec work too. The panel is neither opened nor closed, and while comment mode is on the spec's number pins and outlines are hidden; the speech bubbles stay visible |
| The composer | **Existing comments** on that spot (other people's, resolved ones included) show first. If your question is the same, continue with **답글 달기** (reply); otherwise write a new one in the box below. While you are typing, clicking elsewhere does not move the composer. Finish with **담기** (queue), **바로 등록** (post now), or **취소** (cancel) |
| Queue and post in one go | **담기** adds the comment to a list at the bottom right and the same number appears on the spot in the page. The list survives moving to other screens. **모두 등록** (post all) posts them one by one, and any that fail stay in the list with the reason. **빼기** (remove) deletes one. The list also survives page reloads such as signing in to GitLab again or switching mocks, within that tab; screenshots taken before the reload are dropped |
| Screenshots | When you post or queue, the area around the spot is rendered as an image and attached to the issue, with a blue outline drawn around the element you picked. It does not ask for screen-sharing permission, so it works in embedded in-app browsers and on share links. If the capture fails the comment is still posted and a notice appears below. Untick the checkbox to post without a capture; the choice is remembered |
| `Esc` | Closes one thing at a time: composer, then comment mode, then the panel. If the app has a detail panel or dialog open, Esc closes only that and leaves the spec panel alone |

Only comment mode intercepts clicks on the page. Turn it off and you can operate the page again.

Because comments live in GitLab, **everyone looking at the same screen sees each other's comments.** They are re-read every five seconds and appear in the bubbles, the panel, and the composer. On a share link, you have to sign in to GitLab to see them.

## What the markers mean

| | |
|---|---|
| Green number | A planning item (the number is its number in the spec) |
| Number with a white background and outline | A plan item. The number is the `[3]`-style prefix on the spec name and matches the pin on the page. Outline colour: green = added, orange = changed, grey = unchanged |
| `추가` `변경` `그대로` badges | Whether the plan item adds something develop does not have (added), changes something it has (changed), or leaves it (unchanged). They are summarised under "이 화면에서 바뀌는 곳" ("what changes on this screen") at the top |
| Yellow box | A notice that some changes are outside this screen (in detail panels or dialogs), and how to open them |
| "기존 기획안 항목" ("existing spec items") | On a plan's screen the develop spec items are folded at the bottom. Expanding shows grey numbered pins on the page. On screens the plan does not touch, they are folded under a "바뀐 곳 없음" ("nothing changed") label |
| Grey | An item not linked to the spec |
| Blue speech bubble / dotted-square icon | An element with a comment / a region with a comment |
| Orange badge | Number of unresolved comments |
| `캡처` ("capture") link | The screenshot attached to that comment. It opens in a browser signed in to GitLab |

The panel header shows **the front-end branch you are currently viewing**. When talking to someone else, first check that you are looking at the same branch.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the tool |
| `npm run setup` | Check your environment |
| `npm run check -- --list` | List the check commands, per menu |
| `npm run check -- "설정 >"` | Check that the spec items of that menu's screens find their elements on the page (the argument is a menu name followed by ` >`) |
| `npm run gen` | Regenerate spec files from the knowledge base |
| `npm run snapshot "name"` | Save the whole current spec set as a version |
| `npm run snapshots` | List saved versions |
| `npm run snapdiff -- A B` | Diff two versions |
| `npm run bundle` | Build the bundle for a share link ([Plans and share links](sharing.md)) |
| `npm run check:comments` | Check the comment-issue format |

> **Check one menu at a time.** Running dozens of screens in one go slows the page down towards the end (7 s → 17 s), and elements that are actually fine get reported as "not found".
