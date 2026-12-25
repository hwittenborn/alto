# Contributing to Alto

Thanks for helping out! This guide covers setting up a development environment and how Alto is put together.

## Getting started

```sh
npm install
npm start              # run the app with hot reload
```

| Command                      | What it does                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm test`                   | Unit tests, plus multi-client integration tests against local WebDAV servers                               |
| `npm run lint` / `typecheck` | ESLint / TypeScript                                                                                        |
| `npm run format`             | Prettier                                                                                                   |
| `npm run package` / `make`   | Package the app / build `.deb`, `.rpm` and `.zip` distributables                                           |
| `npm run icons`              | Render the PNG icons from their SVGs (`start`, `package` and `make` do this first)              |

Pull requests are squash merged, so their title becomes the commit on `main`. Titles have to follow
[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (like `fix: keep the window size`), since
`CHANGELOG.md` and the version bump in each release are generated from them.

These environment variables are handy while developing:

| Variable             | Effect                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `ALTO_CONFIG_DIR`    | Use a separate configuration directory, so testing doesn't touch your real accounts                            |
| `ALTO_RCLONE`        | Run this rclone binary instead of the bundled one                                                              |
| `ALTO_BUNDLE_RCLONE` | Set to `0` to build Alto without downloading or bundling rclone. It runs the `rclone` on `PATH` instead        |
| `ALTO_RCLONE_MIRROR` | Download rclone at build time from a mirror of its releases (like `https://downloads.rclone.org`), not GitHub  |
| `ALTO_DEBUG=1`       | Verbose logs                                                                                                   |

## Project layout

Alto is split into packages so the desktop and Android apps share the sync engine:

| Path             | Contents                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| `packages/core`  | `@alto/core`: platform-independent rclone rc client, providers, sync planner and engine, state, RPC    |
| `packages/node`  | `@alto/node`: Node adapters for the rclone daemon, the local file system (chokidar) and `node:sqlite`  |
| `packages/sqlite` | `@alto/sqlite`: the database, over whichever SQLite the platform has |
| `packages/react` | `@alto/react`: renderer-independent React hooks over the Alto state                                    |
| `packages/release` | `@alto/release`: makes the release PRs, tags and GitHub releases, with release-please |
| `apps/desktop`   | The Electron app: the main process (tray, notifications, autostart, sign-in page) and the gtk-js UI    |
| `apps/mobile` | The Android app (Expo), and its Android module in `modules/alto-android` |
| `apps/website`   | The website, with the app running live in the page, and the pictures of Alto made from it              |

## The Android app

`npm run mobile` runs a development build on a connected phone, and reloads it as you edit. It can't run in Expo Go,
which doesn't have rclone.

`npm run make:apk` builds the app into `apps/mobile/dist`. Both need a JDK 17 (`JAVA_HOME`) and the Android SDK
(`ANDROID_HOME`) with the platform, build tools, NDK and CMake it asks for. The build adds rclone's own Android build,
whose checksums are pinned in `apps/mobile/modules/alto-android/fetch-rclone.mjs`.

It's signed with the development key, unless `ALTO_KEYSTORE`, `ALTO_KEYSTORE_PASSWORD` and `ALTO_KEY_ALIAS` say
otherwise. Android only updates an app to one signed with the same key, so CI signs its builds of `main` with Alto's own.
`ALTO_SELF_UPDATE=1` adds the updater, which installs new versions from Alto's GitHub releases (`src/updates.ts`,
`Updater.kt`). Leave it out of builds for app stores.

`npm run make:aab` builds the App Bundle for Google Play instead, without the updater. CI builds one for every push to
`main`, signed with Alto's key: download it from the run, and upload it in the Play Console. Google Play takes each
version only once.

While there are folders to sync, a foreground service keeps Alto alive. The engine only runs when there may be
something to do: a file changed, the phone was unlocked, the connection or charger changed, or 15 minutes went by.
Android can sleep in between (`Work.kt`). Syncing stops entirely while Alto has no access to files, since folders
would look empty then.

## How it works

### rclone

Alto ships with its own copy of rclone, pinned by `RCLONE_VERSION` in `packages/node/src/rclone-install.ts`.
`npm start`, `npm run package` and `npm run make` download that release into `apps/desktop/.rclone/<arch>/` the first time (and
reuse it after that), checking it against the release's checksums. Packaged builds include it as
`resources/bin/rclone`, and `npm start` runs it straight from `.rclone/`. Distribution packages that bring their own
rclone can build with `ALTO_BUNDLE_RCLONE=0`. To move to another rclone release, change `RCLONE_VERSION`.

Alto then runs its own `rclone rcd`, on a random localhost port with random credentials, and talks to it over HTTP:

- File operations (listing, copying, hashing, deleting) go through rclone's `operations/*` calls.
- Logins go through `config/create`, and OAuth providers follow up with `config/oauthstatus`.
- Progress comes from `core/stats`.

### Sync cycles

Each sync cycle:

1. Lists both sides.
2. Applies changes to `.altoignore` first.
3. Plans every path from its local state, its remote state and the state each side had after the last sync. The rule
   table is in `packages/core/src/sync/planner.ts`.
4. Executes the plan, checking right before each overwrite or deletion that the item hasn't changed since it was
   listed.

The last synced state is stored in SQLite. A full cycle runs every 30 seconds and on demand. Local changes reported by
the file watcher are synced half a second after they stop, comparing only the changed paths.

## Adding a provider

Alto can sync with anything rclone has a [backend](https://rclone.org/overview/) for, so adding a provider is mostly
a matter of describing how to log in to it. Everything lives in `packages/core/src/providers.ts`:

1. Add an ID to `ProviderId`.
2. Add an entry to `PROVIDERS`: its name, its rclone backend type, whether it logs in through the browser (`oauth`)
   or a form (`credentials`), the form's fields, and its brand color and icon. A field with a fixed set of choices
   (like Jottacloud's service) is a `select` field with `options`, and shows as a dropdown.
3. Add a case to `buildRemoteConfig`, which turns the login form into the rclone remote's parameters. TypeScript
   reports the missing case until you do. If the backend asks questions while it's set up (its `Config` function),
   answer them with `config_*` parameters named after each question, which rclone doesn't store in the remote.
4. Add a case to `detectProvider`, so existing rclone remotes of that kind are recognized.
5. If the account has a useful short description (like `alice@cloud.example.com`), add it to `describeAccount`.

Then, outside of `providers.ts`:

- If its logo is in [selfh.st/icons](https://selfh.st/icons), set `iconSlug` (and `color: 'FFFFFF'`) and import it
  into `LOGOS` in `apps/desktop/src/renderer/providers.tsx`. If it isn't, add the logo to `assets/logos` as a 1em square SVG and
  import that instead. Without one, the provider gets a generic folder icon.
- If a field needs more than a required check, add the validation to `packages/core/src/validation.ts`.
- Add the provider to the list in the README.

## Pictures of Alto

The Snap Store's banner and screenshots, Flathub's screenshots, the link previews and README.md's screenshot are made by
the website, from the same live UI its homepage shows, so they stay current with the app. Each is listed in
`apps/website/src/media/shots.tsx`, as a page at `/media/shot/<id>`.

- `npm run dev --workspace @alto/website` serves each one as `/media/<id>.png`, captured as you load it, so you can
  edit a picture and reload it.
- `npm run build --workspace @alto/website` writes them all to `apps/website/out/media/`, and the website publishes
  them at `https://alto.hunterwittenborn.com/media/<id>.png`. CI also uploads them as the `media` artifact.

Both capture them in Chromium, through Playwright, which `npm install` downloads (the website's `postinstall`). Playwright
is pinned to an exact version, as each version brings its own Chromium, which can change how the pictures render.
