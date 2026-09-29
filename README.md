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

### Screens (`src/app/`)
Expo Router. Which screens are reachable depends on the auth state (`src/auth/AuthProvider.tsx`):

| State | Screens |
|---|---|
| signed out | `(auth)/sign-in`, `(auth)/sign-up` |
| just signed up | `recovery-phrase` |
| signed in, key not on this device | `unlock` |
| ready | `(app)/`: entry list, `entry/[id]` editor, `settings` |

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

## Not built yet
- **Screens for "forgot password → recovery phrase" and "change password."** The crypto for both is done and tested (`unwrapWithRecoveryPhrase`, `rewrapForPassword`); they still need UI and a Supabase password-reset flow.
- **Search.** It has to run on the device, since the server only has ciphertext.
- **Encrypted photos and attachments.**
- **The real features and design,** which will follow the concept write-up and the Figma file.
