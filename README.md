# Blog Studio (~/itsfurnished/blog)

A local writing tool for the itsFurnished blog. Start it by double-clicking `Blog Studio.command`
(or `npm start` here) → http://127.0.0.1:4322.

## Where things live

| What | Where | Backed up by |
| --- | --- | --- |
| The article (title, subtitle, search details, body) | `../app/blog/articles/<slug>/final.md` | the app repo |
| Description, research, outline, approvals | `articles/<slug>/notes.json` | this project's git |
| Claude's last version of each step (to learn from your edits) | `articles/<slug>/ai/` | this project's git |
| Writing rules Claude follows | `WRITING.md` | this project's git |
| What it has learned: lessons, signal log, progress | `taste/` | this project's git |
| Undo copies from before each Generate/Update (outlines in `<slug>/outline/`) | `data/history/` | nothing (local, gitignored) |

The app holds only the published-format copy; everything about how an article gets written
stays here. New articles stay drafts (`publishedDate: 'YYYY-MM-DD'`) until publish, so the
site's build skips them. `final.md` saves go through the app's own Prettier, so its
format check stays green.

## The flow

1. **What is this article about?** Write it, or click Generate with it empty and Claude proposes
   the most useful article to write next (web search plus the blog's existing articles).
2. **Title**, then **Subtitle**: Generate each; each one is written from everything before it.
3. **Research**: your own links and notes, plus Claude's (web, and the app's code for product
   articles).
4. **Outline**: Generate once, then edit it yourself. Select any part and use the side panel to
   rewrite just that part (with or without instructions), or type a change for the whole outline.
   **Approve outline** unlocks the article.
5. **Article**: same as the outline. **Approve article** makes it an example for future ones.

Every Generate and Regenerate sees your edits to Claude's last version and follows their
direction. The outline, article, and changes can read the app's code, and the code wins over
everything else for facts about itsFurnished.

## How it learns

It learns from everything you write and change, with no button to press:

- **Your edits:** Claude's last version of each field is kept in `articles/<slug>/ai/<step>.md`.
  Whenever you open an article, go back to the list, have Claude write a field, or approve, your
  hand edits since the last check are logged to `taste/log.jsonl` (`<step>.seen.md` marks what's
  been logged, so nothing is learned twice). Fields you wrote yourself are logged whole.
- **Your requests:** every change you ask for in the side panel.
- **Lessons:** every 6 new signals, and on each approval, Opus turns the log into
  `taste/lessons.md` (merged, deduped, the best 40). Every prompt sends the lessons, which win over
  `WRITING.md`. Approved articles become examples.
- **Regenerate** always sees all your edits to Claude's last version and follows their direction.

See and edit the lessons at **What it has learned** (`/taste`).

## Nothing is lost

- Every edit is kept in the browser the moment you type it, saved to disk within a second, retried
  until the save works, and saved immediately when you leave or close the page. Anything that
  never reached the disk is restored the next time you open the article.
- Whatever Claude replaces (any field, by Generate, Regenerate, a change, or Undo) is first
  appended to `articles/<slug>/versions.jsonl`, in git, so any earlier version can be recovered.
- The outline and article also have Undo.

## Claude

Each button runs one headless `claude -p` on your own Claude login (no API key). Title,
subtitle, search description, and research use Sonnet (research can search the web and read
`../app`), and so can the description idea; outline, article, changes, and learning use Opus.

## The editable preview

The Outline and Article tabs render markdown as formatted text you type into directly. They save
back to the site's markdown-lite: `##`/`###` headings, lists, tables, quotes, bold, and links.
Anything else flattens to plain text.
