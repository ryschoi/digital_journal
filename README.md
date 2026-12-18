# Journal

An end-to-end encrypted, offline-first journal for iOS, Android and web, built from one codebase (Expo + Supabase + TypeScript). Product details are in [PRODUCT.md](PRODUCT.md).

## Try it on your phone

The quickest way is **Expo Go**, a free app that runs this project straight from a computer. The project's database settings are already in the repo (`.env`), so there's nothing to set up. You need a computer with [Node.js](https://nodejs.org) (version 20 or later) and [Git](https://git-scm.com), and an iPhone or Android phone.

1. **On your phone,** install **Expo Go** from the App Store or Google Play.
2. **On your computer,** open a terminal and get the code:
   ```sh
   git clone https://github.com/ryschoi/digital_journal.git
   cd digital_journal
   npm install
   ```
3. **Start it:**
   ```sh
   npx expo start
   ```
   A QR code appears in the terminal.
4. **Open it on your phone.** Make sure the phone is on the same Wi-Fi as the computer.
   - **iPhone:** scan the QR code with the Camera app and tap the banner to open it in Expo Go.
   - **Android:** open Expo Go and tap **Scan QR code**.

   The first load takes a minute while the app is sent over.
5. **Create an account** on the sign-in screen with your email and a password (if a confirmation email arrives, click its link, then sign in). Write down the 24-word recovery phrase it shows. Then tap **+** to post a photo, song or note. Your posts are encrypted with your password before they leave the phone, so nobody else, including the author, can read them.

**If it won't connect.** Campus and office Wi-Fi often stop devices from reaching each other. Stop the server (Ctrl+C) and start it through a tunnel instead, then scan the new QR code (say yes if it asks to install `@expo/ngrok`):
```sh
npx expo start --tunnel
```

**Good to know.** Spotify's Now Playing is hidden unless a Spotify app is set up (see below), but songs can still be added by pasting a Spotify or Apple Music link. If Expo Go says the project needs a different version, it's because Expo Go only runs the latest Expo SDK. In that case, ask for an install link to a preview build instead (see [Builds](#builds-eas)).

**Without an account:** create `.env.local` containing `EXPO_PUBLIC_LOCAL_ONLY=true` and start the server again. The app opens straight to an empty journal, and posts stay on that phone only (see Local-only mode below).

## Setup

1. **Install dependencies**
   ```sh
   npm install
   ```
2. **Create a Supabase project** at [supabase.com](https://supabase.com). The free tier is fine.
3. **Create the database table.** In the Supabase dashboard, open **SQL Editor** and run each file in [`supabase/migrations/`](supabase/migrations/) in order: `0001_entries.sql` creates the table, and `0002_entries_grants.sql` lets signed-in users reach it (new Supabase projects don't expose tables to the API by default).
4. **Add your keys.** The committed `.env` points at the author's Supabase project. To use your own, copy `.env.example` to `.env.local` and fill in the values from **Project Settings → API**; `.env.local` overrides `.env`. Only ever put the publishable key in either file, never a secret key.
5. **Email confirmation (optional for development).** Supabase requires new users to confirm their email by default. To skip that while developing, turn off **Authentication → Sign In / Providers → Email → Confirm email**.
6. **Run the app**
   ```sh
   npm start        # dev server, to open in Expo Go
   npm run web      # browser
   npm run ios      # build the native app and run it on the iOS simulator or a plugged-in iPhone
   npm run android  # the same for Android
   ```
   Expo Go works for most things. What needs the app's own build (`npm run ios` or EAS): sorting photos by what's in them (the local `modules/image-labels` module, iOS only), and a redirect address for Spotify that doesn't change with your network (see below).

### Spotify "Now Playing" (optional)
When adding a song to a photo, the **Now Playing** chip adds whatever is playing on the user's Spotify account (`src/lib/spotify.ts`). It signs in with PKCE (no client secret) and asks only to read the current track.
1. Create an app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and put its Client ID in `.env.local` as `EXPO_PUBLIC_SPOTIFY_CLIENT_ID`. Without it the chip is hidden.
2. Under the app's **Redirect URIs**, add the address the app returns to, then press **Save**:
   - the app's own build (`npm run ios`/`android`, or EAS): `journal://spotify-auth`
   - Expo Go: `exp://<your computer's address>:<port>/--/spotify-auth`, which is the `exp://…` address the dev server prints, plus `/--/spotify-auth`. It changes with your network and port, so add a new one when those change. In development the app logs the exact address it sends (`Spotify redirect URI: …`) when you start signing in.

### Builds (EAS)
`eas.json` has two profiles: `preview` (installed directly on registered devices; an APK on Android) and `production` (store builds, build number bumped automatically).
```sh
npx eas-cli@latest build --profile preview --platform ios
```
EAS doesn't upload `.env.local` (it's git-ignored), so set the `EXPO_PUBLIC_…` values for the `preview` and `production` environments in EAS (`npx eas-cli@latest env:create`), or the build will have no Supabase keys or Spotify client ID.

### Local-only mode (development)
To use the app without an account, add `EXPO_PUBLIC_LOCAL_ONLY=true` to `.env.local` and restart the dev server. The app opens straight to the journal. Entries are encrypted with a key kept only on this device and never sync. Remove the line to go back to accounts and sync.

## Checks

```sh
npm test           # unit tests (crypto + sync merge rules)
npm run typecheck
npm run lint
npm run tokens     # regenerate native tokens after editing styles/tokens.css
```

## How it works

### Encryption (`src/crypto/`)
- A random 32-byte **master key** encrypts every entry with XChaCha20-Poly1305. Each entry's id is included as associated data, so ciphertext can't be moved from one entry to another.
- The master key is protected by the user's password. The password goes through **Argon2id**, and the result is split into two keys:
  - a **key-encryption key**, which wraps the master key and never leaves the device
  - an **auth password**, which is what Supabase receives. Supabase never sees the real password, so it can't derive the keys.
- The wrapped master key is stored in the user's Supabase `user_metadata`. It's stored twice: once wrapped by the password and once by a **24-word recovery phrase** shown at sign-up.
- Where the unlocked key is kept on the device:
  - **iOS/Android:** Keychain / Keystore via `expo-secure-store`, so the app stays unlocked across restarts.
  - **Web:** `sessionStorage`, so closing the tab locks the journal and the user types their password again on the unlock screen.

### Offline-first storage and sync (`src/db/`, `src/sync/`)
- The **local database is the source of truth** for the UI:
  - iOS/Android: SQLite
  - Web: IndexedDB
- Entries are stored encrypted on the device too.
- Writes happen locally first and mark the row `dirty`. The sync engine then pushes dirty rows and pulls anything that changed on the server. It runs:
  - after local edits (debounced)
  - on reconnect
  - when the app comes back to the foreground
  - every 60 seconds
- **Conflicts are last-write-wins**, based on the edit time. The same rule applies on the device (`src/sync/merge.ts`) and on the server (a Postgres trigger), so all devices end up with the same result.
- Deletes are **tombstones** (a deleted flag instead of removing the row), so they sync to other devices too.
- Entries carry their photos, so one can be several megabytes. Both directions move a few at a time: pulls list changed ids in pages of 500, then fetch 8 entries per request (halved, down to one, if the server times out); pushes stop at 50 entries or about 3 MB of ciphertext per request.
- **Reading the journal** (`listJournal` in `src/posts/posts.ts`): entries already decrypted are kept **in memory only**, by id and edit time, so after a change only new or edited entries are read and decrypted (the store stays ciphertext). Opening the app still decrypts everything once; photos inside posts make that the slow part (see "Not built yet"). It reads newest first, in batches, with a break between batches so the app keeps drawing; the launch screen (`LaunchScreen.tsx`) stays up until the whole journal has been read. In development it logs how long that took (`[journal] …`, counts and times only), and `src/lib/perfLog.ts` logs slow renders and moments the JS thread was too busy to answer touches. `usePosts.ts` shares one copy across screens, and creating or deleting a collection updates it straight away rather than waiting for the reload.

### Screens (`src/app/`)
Expo Router. Which screens are reachable depends on the auth state (`src/auth/AuthProvider.tsx`):

| State | Screens |
|---|---|
| signed out | `(auth)/sign-in`: signing in and creating an account on one screen |
| just signed up | `recovery-phrase` |
| signed in, key not on this device | `unlock` |
| local-only mode, entries here but not their key | `key-missing` (nothing is deleted until the user says so) |
| ready | `(app)/index`: three pages side by side, swiped between (`src/components/home/Home.tsx`): **Posts**, **Collections** and **Songs**. It opens on Posts. `settings` is the account page (email, sync status, Sync Now, Sign Out), opened as a modal from the profile button; `collection/[id]` is pushed full screen |

### Design system: Quiet Ground (`styles/`, `src/theme/`)
- `styles/tokens.css` is the **single source of truth**. The full reference is `docs/design-system.html`; open it in a browser.
- Components ask for colors by **role**, never by hex: `colors.bg`, `colors.surface`, `colors.text`, `colors.primary`, and so on (see `useTheme()`).
  - **Web:** each role is the CSS variable itself (`var(--bg)`). `tokens.css` is imported globally, so dark mode and `data-theme` work purely in CSS.
  - **iOS/Android:** native apps can't run CSS, so `npm run tokens` reads `tokens.css` and writes `src/theme/tokens.generated.ts`. **Run it after editing tokens.css.**
- **Fonts:**
  - Web: loaded from Google Fonts, the same request as the design doc.
  - iOS/Android: bundled via `@expo-google-fonts`, so type works offline.
  - Type styles (display, h1–h3, body, reading, small) live in `src/theme/typography.ts`. Journal entries use the serif **reading** style.
- **Components** (`src/components/ui.tsx`) follow the design doc: Button (primary / secondary / quiet / accent / danger), TextField, Card, Notice, Tag.
  - Keep **accent** to one action per screen.

### Posts (`src/posts/`, `src/components/feed/`)
- Each post is one entry: a note, a song, or up to 10 photos, and songs and photos can have a note written with them. Photo posts can also have a typed location (a place name, no coordinates). Its encrypted blob holds just that (`src/posts/types.ts`); new kinds need no server changes.
- A post's date is its entry's `created_at`, which the server keeps as first written, unless the user sets another date; that date is kept in the encrypted blob (`date`) and wins. The feed groups posts by day in the device's time zone.
- **The Posts page** (`MapFeed.tsx`) shows posts two ways, switched from the header: scattered on a **map** (`PostMap` in `PhotoMap.tsx`), or as a **feed** (`Feed.tsx`), newest first, scrolling under a blurred header that shows the day at the top. Tapping a photo on the map glides it to its place in the feed, and tapping a post in the feed takes it back. A **Type** and a **Time** filter at the top (`PostFilterSwitch.tsx`, `postFilters.ts`) narrow both to posts with a song, photos or a note, and to a time of day.
- "+" fans out Note / Song / Photo / Camera, then a sheet (`Composer.tsx`) to write the note and post. Every post ends with a caption (its words, the time, and ⋮ to edit or delete; holding the post does the same). Song posts pick a small or large cover.
- **Posting many photos at once** (`src/posts/bulk.ts`): up to 30 can be picked together and posted together (in posts of up to 10) or one post each, dated by when each photo was taken (from its EXIF) or by today.
- Entries from before posts are turned into posts the first time they're read (`src/posts/legacy.ts`, unit tested): each day board's notes, photos and songs become posts on that day, in the order the board read, and title + body entries become a note. Stamps and captions are dropped. The posts' ids are derived from the old entry's id with an HMAC keyed by the master key, so two devices converting the same entry make the same posts.
- **Songs.** A song is added by pasting a Spotify or Apple Music link (`src/posts/song.ts` reads its title, artist and artwork from the public page or Apple's lookup API) or with Spotify's Now Playing (see Setup). The feed and a collection's playback play a 30-second preview of the song behind the post in view (`usePreview.ts`), faded in and out, pausing the user's own music only once a preview is actually heard. Previews are found by searching Apple's public iTunes API for the song's title and artist, so those (not the post) are sent to Apple. The **Songs** page (`SongStack.tsx`) shows every song as a stack of covers.
- **What's in a photo.** When a photo is posted, its main colours (`palette.ts`) and, on iOS, Apple Vision's labels for it (`scene.ts`, `subjects.ts`: food, nature, people, animals, the city) are worked out on the device and kept in the encrypted post, for sorting later. Nothing is sent anywhere.
- **Collections** (`src/components/collections/`) gather posts under a name; a post can be in any number of them. Each collection is an entry of its own whose encrypted blob is `{ kind: 'collection', name, postIds, cover? }` (`src/posts/types.ts`), so the server can't tell it from a post and needs no changes. `cover` is the picture chosen for it (a photo, or a song's album cover); without one it's the newest picture. Posts are added from a post's menu (Add to Collection), from the New Photo sheet, or with the collection's +; a deleted post's id stays in its collections and is skipped when shown. The **Collections** page (`CollectionsPage.tsx`) shows them as a row of covers.
  - **Premade collections** (`src/posts/smartCollections.ts`): "This past week" and "This past month" are rules worked out from the posts each time, never saved, so they can't be edited, renamed or deleted.
- A collection opens full screen (`src/app/(app)/collection/[id].tsx`):
  - Its **photos** are gathered in a round cluster on a map like the Posts page's, newest in the middle; the header's button switches it to a feed of everything in it, as on the Posts page. Tapping a photo zooms in on it.
  - **Playback**: the play button tours the photos oldest to newest (`src/posts/playback.ts`), showing what was written around then over them, with the song from then playing underneath. Photos with songs are spread out so the music doesn't change too often (`spreadSongs.ts`). Its options set the speed and can reduce motion.
  - Its **songs and notes** are its "liner notes", in a sheet over the bottom of the map (`LinerNotes.tsx`): down, the songs' covers stacked and how many of each; halfway up, the soundtrack (each song opens in its app) and the notes; dragged further, nearly the whole screen. It opens down if there are photos, otherwise halfway for mostly songs and all the way for mostly notes.
  - Tapping its **name** opens a popover (`CollectionInfo*.tsx`; the system popover on iOS) to rename it, see how many photos, songs and notes are in it, choose its cover, or delete it (its posts stay).
  - Holding a photo, song or note takes it out.
- Photos are resized to at most 1200px JPEG and stored base64 inside the post, with a 360px thumbnail for the map and grids (`thumbs.ts`; photos posted before thumbnails get one made each session). Moving photos to separate encrypted attachments is listed below.

## Not built yet
- **Screens for "forgot password → recovery phrase" and "change password."** The crypto for both is done and tested (`unwrapWithRecoveryPhrase`, `rewrapForPassword`); they still need UI and a Supabase password-reset flow.
- **Search.** It has to run on the device, since the server only has ciphertext.
- **Photos as separate encrypted attachments,** instead of inside the post's entry. This is most of what's left of the time the app takes to open, since every photo is decrypted up front.
- **iOS Home Screen widgets** (outside the app). These need a small WidgetKit extension written in Swift.
- **Sorting by photo colour or subject.** The colours and Vision labels are saved with each photo, but nothing in the app uses them yet.
- **Spotify on web.** Sign-in would need its own redirect page, so the Now Playing chip only shows on iOS and Android.
