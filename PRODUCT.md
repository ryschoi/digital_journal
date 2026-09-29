# Digital Journal — Product Spec

## Platforms
- Mobile app (iOS / Android)
- Web app (browser)
- Built from one codebase

## Core requirements
- **End-to-end encryption.** Entries are encrypted on the device before they reach the server. The server only ever stores ciphertext.
- **Offline-first.** Entries can be created and edited with no connection. They're stored locally and synced when the device is back online.
- **Accounts + sync.** Users sign up and log in, and entries stay in sync across all their devices.

## Tech stack
- Expo (React Native + Expo Router, including the web target)
- Supabase (auth, Postgres, storage, row-level security)
- TypeScript

## Concept
_TODO: to be written up after the user explains the concept._

## Features
### MVP
_TODO_

### Later
_TODO_

## Open questions
- **Password / key recovery.** With E2EE, a forgotten password can mean lost entries. Options: a recovery key shown at signup, or recovery through a trusted device.
- **Search.** The server can't search encrypted entries, so search has to run on the device.
- **Media.** If photos or audio are supported, they need to be encrypted too.
- **Server-side features.** Anything that has to read entry content on the server (e.g. AI prompts or insights) would need to run on the device or be an explicit opt-in.
