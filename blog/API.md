# The blog

| Where | What |
|---|---|
| `index.html`, `<address>/`, `feed.xml`, `sitemap.xml` | What readers get. Written by the server when a post is published |
| `editor/` | Where posts are written |
| `markdown.js` | Markdown and our own blocks. The editor and the published pages both use it |
| `pages.js`, `page.js`, `blog.css` | The pages, what they do, and how they look |
| `art/` | The pixel painter and everything it can draw |
| `../server/` | Drafts, publishing and the call to Claude. See `server/README.md` |

## Writing

Ordinary markdown works: headings, lists, links, quotes, tables, code, pictures. HTML is shown as text, never run. In the
editor, type `/` on an empty line to pick any of these.

| Block | Write |
|---|---|
| Callout | `> [!note] Title` then `> text`. Also `tip`, `warning`, `danger` |
| Quote | `> words`, and `> -- Name` on the last line for who said it |
| Code | ```` ```js title="index.js" {2,4-6} ````: a file name and lit lines, both optional |
| Code tabs | `:::tabs`, then one code block for each language, then `:::` |
| Steps | `:::steps`, then `### Name` and text for each step, then `:::` |
| Pixel scene | `![A lighthouse at night](scene "A caption")` |
| Bar chart | `:::chart bars title="Solve time" unit="seconds"`, then `Name: 12` a line. End one with `*` to light it |
| Line chart | `:::chart line title="Orders" unit="per day"`, then `Mon: 4` a line |
| Map | `:::map title="Where"`, then `Victoria: -4.62, 55.45 \| 38 ms` a line |
| Figures | `:::figures`, then `98% \| what it means` a line |
| Compare | `:::compare`, then `### Name` and text for each side |
| Toggle | `:::toggle A question`, then the answer |
| Buttons | `:::buttons`, then `[Start building](/signup/)` a line |
| Small ones | `==highlight==`, `:key[Ctrl K]`, `:flag[sc]` |

Every `:::` block ends with `:::` on its own line.

## Covers

The title is turned into a scene, and the scene into pixels.

1. **The scene** is a short description: a place, a time of day, and the things in it. `art/compose.js` makes one from the
   words in the title. With a key, Claude makes it instead (`art/brief.js` holds what it is asked and checks the answer).
2. **The picture** is drawn by `art/painter.js`, which is the homepage hero's own code: the same 3-pixel cells, light,
   dithering and colours. The colours are limited to the ones the homepage uses (`art/ink.js`).

Each cover is drawn in five shapes from the same scene (`art/shapes.js`), always leaving room for the title. Recent covers
are avoided, so no two look alike. No cover has a logo in it. The eleven scenes from the homepage can be picked by hand; they are in
`art/ready/`, and `art/homepage.mjs` draws them again if the homepage changes.

## A post

```json
{
  "id": "k3f9a0c2", "rev": 4, "slug": "introducing-batch-orders", "status": "draft",
  "title": "Introducing batch orders", "description": "One sentence.", "category": "Product",
  "date": "2026-12-18", "updated": "2026-12-18T09:30:00.000Z", "changed": false,
  "markdown": "The post.",
  "cover": { "scene": { "mark": "parachute/isles/golden" }, "ready": null, "alt": "Pixel art of…", "by": "title", "tone": { "shade": 0.2, "top": 0.2 } }
}
```

`rev` goes up by one on each save, and a save with an old `rev` is refused, so two windows cannot overwrite each other.
`changed` is true when a published post has edits that readers cannot see yet. `cover.by` is `title` when the picture follows the
title and `hand` when somebody chose it.

## Addresses

All under `/api/v1/blog`. Every one needs an editor; others get `401`. Errors are `{ "error": { "code", "message" } }`, and
the message can be shown as it is.

| | Send | Get |
|---|---|---|
| `GET /status` | | `{ claude, publish }`: whether a key is set, and whether publishing works |
| `GET /posts` | | `{ posts }`, newest first, without their text |
| `GET /posts/:id` | | `{ post }` |
| `PUT /posts/:id` | the post | `{ rev, updated, changed }`, or `409 changed` |
| `DELETE /posts/:id` | | `{ deleted: true }`. Takes it off the blog too |
| `POST /posts/:id/publish` | `{ share }`: the 1200 by 630 PNG with the title, as a data address, or null | `{ post, url }`, or `409 address_taken` |
| `POST /posts/:id/unpublish` | `{}` | `{ post }` |
| `POST /posts/:id/files/:name` | the picture or video itself, up to 12 MB | `{ name }` |
| `GET /posts/:id/files/:name` | | the file |
| `POST /cover` | `{ title, description, avoid }` | `{ scene }`, or `{ "scene": null }` to have the page make its own |
