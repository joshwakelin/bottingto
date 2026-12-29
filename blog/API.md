# The blog

| Where | What |
|---|---|
| `index.html`, `<address>/`, `feed.xml`, `search.json`, `sitemap.xml` | What readers get. Written by the server when a post is published |
| `mail/` | The page the links in our emails open. `node blog/mail/make.mjs` builds it from `pages.js` |
| `editor/` | Where posts are written |
| `markdown.js` | Markdown and our own blocks. The editor and the published pages both use it |
| `pages.js`, `page.js`, `blog.css` | The pages, what they do, and how they look |
| `title.js` | Words in a title that wear a colour |
| `search.js` | Finds posts by what somebody types: other forms of a word, small slips, and words inside the posts |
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

1. **The scene** is a few words of data: which place, in which light, and a number that settles the rest, such as
   `{ "studio": "exchange", "rig": "steel", "seed": 404, "mark": "exchange/steel/right" }`. A cover shows a whole place full of small
   things: a telephone exchange, a vault wall, a warehouse, a library, robots in their charging bays. `art/places.js` holds the ones
   we built, each with the words that mean it, and `art/closeup.js` picks one from the title.
   **With a key, Claude makes the cover instead, and it can show anything.** It stages a scene, a place with something going on in it: a
   robot being mended on a workbench, a night train under the moon. It sets it with the props in `art/kit.js` (over a hundred, from a cup to
   a harbour crane, at their real sizes) and with things it designs itself out of plain shapes. `art/stage.js` builds it. What makes our covers one set is not up to Claude: the camera, which
   frames the scene by itself, the one hard light and the lamps in the picture that light what is round them, the dark left side, the ground,
   walls, water and sky, and the painter. Everything obeys gravity, and nothing may be repeated over and over. `art/brief.js` holds what
   Claude is asked and checks the answer. To add a prop, add it to `KIT`: Claude is told of it by itself.
   **Scene details** are what the writer types to steer it: "A library in warm light". They outrank the title. A writer may also ask for
   somewhere outdoors ("A red tent by a lake at night, two boats far away"): `art/ask.js` reads that and `art/compose.js` stages a
   landscape. Without a key the editor says which words it cannot draw. With one, Claude stages what they ask for, in our style. A cover made from details stays put when the title changes. They are kept with
   the draft as `details` and never go out with the post.
2. **The picture** is drawn by `art/studio.js`, in the homepage's 3-pixel cells, light, shadows and dither, in colours fitted to the
   picture. Landscapes are drawn by `art/painter.js`, the homepage hero's own code.

What every place has in common, so that the blog stays one thing: the left is nearly black, for the title; the rest is hundreds of crisp
little things in dark steel, with one lamp that lights one part best and lets the rest fall into shade; a few bright colours, used thinly,
over about a sixth of it at most; small lamps in mint and amber; nothing out of focus, nothing outlined, no single object blown up. The
views differ: along a wall, down an aisle, over a desk, up at a building. To add a place, add it to `PROPS` in `art/places.js`; the tests draw it in every light it names.

Each cover is drawn in five shapes from the same scene (`art/shapes.js`), always leaving room for the title. The last fourteen covers
are avoided, in both place and light, so neighbours never look alike. No cover has a logo in it. The eleven scenes from the homepage can be picked by hand; they are in
`art/ready/`, and `art/homepage.mjs` draws them again if the homepage changes.

### Covers move

A cover plays live. It is never a loop and there is no animated file: the page carries the scene itself (about 200 bytes, or 3 to 6 KB for one Claude staged, in `data-scene`
on `.cells`) and `art/play.js` draws it again fifteen times a second over the still picture. Lamps blink, each in its own time, windows go
dark and light again, robots blink; in a landscape, `art/motion.js` moves water, clouds, leaves and sails. The first picture is exactly
the still, so nothing jumps when it starts.

- The drawing is done in `art/worker.js`, off the page's own thread, so scrolling never waits for it. A big cover takes a few seconds to
  get ready and the still is there meanwhile. If anything fails, the still stays. Only the painter a scene needs is fetched.
- `page.js` plays the big cover while it is in view, and the small ones when pointed at, or while in view on a touch screen. Out of view,
  or in a hidden tab, nothing is drawn. A button pauses them all, and every page remembers it.
- Nothing plays, and none of this is fetched, for readers who ask their device for less motion or less data.
- Covers picked from the homepage stay still, and so do scenes inside a post, where movement would pull at the reader's eye.
- `/blog/art/*.js` has to be served next to the posts, as JavaScript, from the same site.

## A post

```json
{
  "id": "k3f9a0c2", "rev": 4, "slug": "introducing-batch-orders", "status": "draft",
  "title": "Introducing batch orders", "fills": [[12, 24, "seychelles"]],
  "description": "One sentence.", "category": "Product",
  "author": { "username": "…", "picture": null, "role": "", "bio": "" },
  "date": "2026-12-18", "updated": "2026-12-18T09:30:00.000Z", "changed": false,
  "markdown": "The post.",
  "cover": { "scene": { "mark": "exchange/steel/right" }, "ready": null, "alt": "Pixel art of…", "by": "title", "tone": { "shade": 0, "top": 0.1, "small": 0.1 } }
}
```

`title` is always plain text. `fills` says which of its characters wear a colour: from, to, and `green`, `blue`, `gold`, `pink`
or `seychelles`. In the editor, select words in the title to give them one.

`author` is set by the server from whoever is logged in when the post is first saved; what the page sends is ignored. Only
`username` is needed. With no `picture`, the page shows the one everybody starts with, `account/photos/default.svg`. `role` and `bio`
show at the end of the post. A post with no author shows none, and search engines are told it is by bots.sc. "Updated" shows
when a post was published again on a later day than it came out.

`rev` goes up by one on each save, and a save with an old `rev` is refused, so two windows cannot overwrite each other.
`changed` is true when a published post has edits that readers cannot see yet. `cover.by` is `title` when the picture follows the
title and `hand` when somebody chose it.

`status` is `draft`, `scheduled` or `published`. A scheduled post also has `at`, the moment it goes out, and `email`, whether readers
are told of it then. It goes out as it is saved at that moment, so it can be written on until then. One that could not go out, because
its address was taken meanwhile, becomes a draft again with the reason in `why`. `told` is true once readers have been emailed about a
post: that happens once, however often it is published. No post says it came out on a day that is still to come.

## New posts by email

The form is on the blog's first page and at the end of every post. It belongs to the accounts API (`server/accounts/readers.js`), which has
the database and the mailer, under `/api/v1/readers`. None of these needs an account.

| | Send | Get |
|---|---|---|
| `POST /readers` | `{ email }` | `{ sent: true }`, always the same, whether or not the address is already on the list |
| `POST /readers/confirm` | `{ token }` from the email | `{ email }`, or `400 old_link` after three days |
| `POST /readers/stop` | `{ token }` from any email | `{ stopped: true }`, always |
| `POST /readers/stop/:token` | what a mail program's own unsubscribe button sends | `{ stopped: true }` |

## Addresses

All under `/api/v1/blog`. Every one needs an editor; others get `401`. Errors are `{ "error": { "code", "message" } }`, and
the message can be shown as it is.

| | Send | Get |
|---|---|---|
| `GET /status` | | `{ claude, publish, readers, user }`: whether a key is set, whether publishing works, how many people get new posts by email (null when that is off), and who is writing |
| `GET /posts` | | `{ posts }`, newest first, without their text |
| `GET /posts/:id` | | `{ post }` |
| `PUT /posts/:id` | the post | `{ rev, updated, changed, status }`, or `409 changed` |
| `DELETE /posts/:id` | | `{ deleted: true }`. Takes it off the blog too |
| `POST /posts/:id/publish` | `{ share, email }`: the 1200 by 630 PNG with the title, as a data address, or null, and whether to tell readers | `{ post, url, sent }`, or `409 address_taken`. `sent` is how many are being emailed, or null if that went wrong |
| the same | `{ share, email, at }`, with a moment to come such as `2027-01-03T09:00:00Z` | `{ post }`, now `scheduled`. Send it again to change the moment |
| `POST /posts/:id/unpublish` | `{}` | `{ post }`. Also stops a scheduled one |
| `POST /posts/:id/files/:name` | the picture or video itself, up to 12 MB | `{ name }` |
| `GET /posts/:id/files/:name` | | the file |
| `POST /cover` | `{ title, description, details, avoid }` | `{ scene }`, or `{ "scene": null }` to have the page make its own |
