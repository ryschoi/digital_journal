# Journal

An end-to-end encrypted, offline-first journal for iOS, Android and web, built from one codebase (Expo + Supabase + TypeScript). Product details are in [PRODUCT.md](PRODUCT.md).

## Setup

1. **Install dependencies**
   ```sh
   npm install
   ```
2. **Create a Supabase project** at [supabase.com](https://supabase.com). The free tier is fine.
3. **Create the database table.** In the Supabase dashboard, open **SQL Editor**, paste in [`supabase/migrations/0001_entries.sql`](supabase/migrations/0001_entries.sql), and run it.
4. **Add your keys.** Copy `.env.example` to `.env.local` and fill in the values from **Project Settings → API**.
5. **Email confirmation (optional for development).** Supabase requires new users to confirm their email by default. To skip that while developing, turn off **Authentication → Sign In / Providers → Email → Confirm email**.
6. **Run the app**
   ```sh
   npm run web      # browser
   npm run ios      # iOS simulator or Expo Go
   npm run android  # Android emulator or Expo Go
   ```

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
- **Reading the journal** (`listJournal` in `src/posts/posts.ts`): entries already decrypted are kept **in memory only**, by id and edit time, so after a change only new or edited entries are read and decrypted (the store stays ciphertext). Opening the app still decrypts everything once; photos inside posts make that the slow part (see "Not built yet"). It reads newest first, in batches: the newest few are shown straight away while the rest are read, with a break between batches so the app keeps drawing. In development builds it logs how long that took (`[journal] …`, counts and times only). `usePosts.ts` shares one copy across screens, and creating or deleting a collection updates it straight away rather than waiting for the reload.

### Screens (`src/app/`)
Expo Router. Which screens are reachable depends on the auth state (`src/auth/AuthProvider.tsx`):

| State | Screens |
|---|---|
| signed out | `(auth)/sign-in`, `(auth)/sign-up` |
| just signed up | `recovery-phrase` |
| signed in, key not on this device | `unlock` |
| ready | `(app)/index`: the profile (calendar, then collections), the posts and the songs side by side, swiped between (`src/components/home/Home.tsx`); it opens on the posts, which a header button switches between the photo map and the feed; `settings` as a modal; `collection/[id]` pushed full screen |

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
- A post's date is its entry's `created_at`, which the server keeps as first written, so posts can't be moved to another day. The feed groups them by day in the device's time zone.
- The feed (`Feed.tsx`) is the Posts page's other view, switched to from its header: posts newest first, one after another, scrolling under a blurred header that shows the day at the top. "+" fans out Note / Song / Photo / Camera, then a sheet (`Composer.tsx`) to write the note and post. Every post ends with a caption (its words, the time, and ⋮ to edit or delete; holding the post does the same). Song posts pick a small or large cover.
- Entries from before posts are turned into posts the first time they're read (`src/posts/legacy.ts`, unit tested): each day board's notes, photos and songs become posts on that day, in the order the board read, and title + body entries become a note. Stamps and captions are dropped. The posts' ids are derived from the old entry's id with an HMAC keyed by the master key, so two devices converting the same entry make the same posts.
- **Collections** (`src/components/collections/`) gather posts under a name; a post can be in any number of them. Each collection is an entry of its own whose encrypted blob is `{ kind: 'collection', name, postIds, cover? }` (`src/posts/types.ts`), so the server can't tell it from a post and needs no changes. `cover` is the picture chosen for it (a photo, or a song's album cover); without one it's the newest picture. Posts are added from a post's menu (Add to Collection) or the collection's +; a deleted post's id stays in its collections and is skipped when shown. The profile page (`src/components/profile/Profile.tsx`) shows the calendar with the collections under it. A collection opens full screen (`src/app/(app)/collection/[id].tsx`):
  - Its **photos** are scattered on the same map as the Posts page (`PostMap` in `PhotoMap.tsx`), running up under the blurred header.
  - Its **songs and notes** are its "liner notes", in a sheet over the bottom of the map (`LinerNotes.tsx`): down, the songs' covers stacked and how many of each; halfway up, the soundtrack (each song opens in its app) and the notes; dragged further, nearly the whole screen. It opens down if there are photos, otherwise halfway for mostly songs and all the way for mostly notes.
  - Tapping its **name** opens a popover (`CollectionInfo*.tsx`; the system popover on iOS) to rename it, see how many photos, songs and notes are in it, choose its cover, or delete it (its posts stay).
  - Holding a photo, song or note takes it out.
- Photos are resized to at most 1200px JPEG and stored base64 inside the post. Moving photos to separate encrypted attachments is listed below.

## Not built yet
- **Screens for "forgot password → recovery phrase" and "change password."** The crypto for both is done and tested (`unwrapWithRecoveryPhrase`, `rewrapForPassword`); they still need UI and a Supabase password-reset flow.
- **Search.** It has to run on the device, since the server only has ciphertext.
- **Photos as separate encrypted attachments,** instead of inside the post's entry. This is most of what's left of the time the app takes to open, since every photo is decrypted up front.
- **iOS Home Screen widgets** (outside the app). These need a small WidgetKit extension written in Swift.
- **The real features and design,** which will follow the concept write-up and the Figma file.
