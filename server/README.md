# The blog's server

Keeps drafts, draws the pictures and publishes posts as plain files under `/blog/`. Readers never need it: once a post is
published it is ordinary HTML and PNG. The cover goes up still and starts to move a little later, once the server has drawn its
loop on a spare core.

## Start it

```bash
cd server
npm install
npm start
```

Then open http://localhost:4321/blog/editor/. It needs Node 22 or later and only answers this computer.

## Let Claude choose the covers

Put your key in `server/.env`, which git ignores, and start the server again:

```
ANTHROPIC_API_KEY=your-key
```

From then on the editor asks Claude (`claude-opus-5-6`) what a cover should show when you finish a title. Claude only
chooses the scene. The picture is still drawn cell by cell by the painter in `blog/art/`, so it always looks like the
homepage. Without a key, or when Claude cannot be reached, the scene is made up from the words in the title instead.

- The key stays on the server. No page ever receives it.
- If Claude declines a title, another Claude model picks it up (`fallbacks` in `claude.js`).
- Claude Opus 5.6 needs 30-day data retention on your Anthropic account.

## Put a name on the posts

Add a username to `server/.env` and start the server again. Posts you write from then on carry it, with one of our default
pictures. This is only for your own computer: on the real site it comes from whoever is logged in (`who`, below).

```
BLOG_AUTHOR=your-username
```

## Put it on your own server

`blog.js` takes a web `Request` and gives a `Response`, or `null` when the address is not its own:

```js
import { blog } from './server/blog.js';
import { claude, hasKey } from './server/claude.js';

const handle = blog({
  site: '/srv/bots.sc',              // the folder with index.html in it
  data: '/srv/bots.sc-data',         // drafts and uploads, outside the site
  origin: 'https://bots.sc',         // where the editor is opened from
  isEditor: async (request) => false, // your sign-in check: true only for people who may publish
  who: async (request) => null,      // who that is: { username, picture, role, bio }. Only username is needed
  idea: hasKey() ? claude() : null,
});
```

Call `handle.animate()` once when your server starts: it finishes any cover loop that a restart cut short. `moves: false` keeps
covers still.

Nobody can edit until `isEditor` says so. The author comes from `who` and never from the page, so nobody can sign a post as
somebody else. `index.js` is for your own computer: do not put it on the internet.

## Check it

```bash
npm test
```

The tests use a stand-in for Claude, so they cost nothing and need no key.
