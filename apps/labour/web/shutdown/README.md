# Final shutdown deploy

This replaces app.fernlabour.com with a "Fern Labour has closed" page and removes the installed app from people's devices.

## Files

| File | Purpose |
| --- | --- |
| `site/index.html` | The closed page. Every path returns it, including old invite links, `/history` and home-screen launches. |
| `site/sw.js` | Replaces the app's Workbox service worker at the same URL. On the next visit it takes over, deletes the app's caches, unregisters itself and reloads the window onto the closed page. |
| `site/cleanup.js` | Runs on the closed page and clears what the app left on the device: local storage, IndexedDB (the offline queue and cached contractions) and any leftover worker or cache. |
| `site/_headers` | Security headers. They also stop `sw.js` being cached, so browsers always pick up the kill switch. |
| `wrangler.jsonc` | Deploys `site/` to the existing `fern-labour-app` Worker, in place of the app. |

The date appears in three places: `site/index.html`, `src/config/shutdown.ts` (app banner) and `apps/marketing/web/config/shutdown.ts` (marketing banner). If the date changes, update all three.

## On shutdown day

1. Check the wording and date in `site/index.html`.
2. Disable the app's CI/CD. Otherwise a later push to `main` would redeploy the full app over this page:
   ```sh
   gh workflow disable "Labour Web CI/CD"
   ```
3. From `apps/labour/web`, run:
   ```sh
   npx wrangler deploy -c shutdown/wrangler.jsonc
   ```
4. Open https://app.fernlabour.com and https://app.fernlabour.com/history. Both should show the closed page.

### Optional: close the marketing site too

The same folder works on Cloudflare Pages. When no `404.html` exists, Pages returns `index.html` for unknown paths, so old blog links also land on the closed page.

```sh
gh workflow disable "Marketing Web CI/CD"
npx wrangler pages deploy apps/labour/web/shutdown/site --project-name=<marketing Pages project>
```

Nothing on the marketing site registers `sw.js`, so it does nothing there.

## Keep it deployed while you hold the domain

The kill switch only runs when an installed copy is opened and fetches `/sw.js` from app.fernlabour.com. Someone who doesn't open the app until next spring still needs this page to be live then. If the domain lapses, whoever registers it next controls what those home-screen icons open.

## How it was tested

The test used headless Chrome against a local server with the SPA fallback that Cloudflare uses:

1. The production build's service worker was installed, controlled the page and precached the app.
2. The server switched to `site/`, and the browser opened `/history`.
3. The old cached app loaded first.
4. The browser then fetched the new `/sw.js`. The worker cleared the caches, unregistered itself and reloaded the window.
5. The window ended on the closed page with no service workers, caches, local storage or IndexedDB left.
