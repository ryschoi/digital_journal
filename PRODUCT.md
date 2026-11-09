# Digital Journal — Product Spec

## Platforms
- **Mobile app (iOS / Android): primary.** Design and test for phones first.
- Web app (browser): kept working for now, but not a focus. Mobile may end up being the only target.
- Built from one codebase (Expo). A Swift rewrite was considered and rejected.

## Core requirements
- **End-to-end encryption.** Entries are encrypted on the device before they reach the server. The server only ever stores ciphertext.
- **Offline-first.** Entries can be created and edited with no connection. They're stored locally and synced when the device is back online.
- **Accounts + sync.** Users sign up and log in, and entries stay in sync across all their devices.

## Tech stack
- Expo (React Native + Expo Router, including the web target)
- Supabase (auth, Postgres, storage, row-level security)
- TypeScript

## Concept
A journal shaped like social media, but only for you: you **post** your life as it happens, and there's no one else. No friends, no following, and no feed but your own. It's for documenting your own life, not performing it.

Post whenever, and as much as you like. Each post is one thing: a **note**, a **song**, or **photos**, and songs and photos can have a note written with them. A post's date is when you posted it, and it can't be changed (as on Instagram). Days aren't containers you fill in; they're how your posts are grouped when you look back.

The look and feel copies the iPhone: a dark board with a date header, frosted glass controls, and "+" that fans out what you can post: cards on a curve along the bottom of the screen that spin when swiped.

## Features
### MVP
- **Your feed is the main page.** Your posts, newest first, one after another at full width, grouped by day. The header shows the day of the post at the top, and the posts scroll under it through a blur.
- **Two pages, no history.** The feed and the calendar sit side by side; swipe between them (calendar on the right) or use the calendar button. Tapping a day in the calendar slides back to the feed at that day. There are no back buttons: wherever you go is where you are. Settings opens as a sheet with Done.
- **Posting:** "+" fans out Note, Song, Photo and Camera. Then a sheet shows what you're posting as it will look, with room to write; Post puts it at the top of the feed.
- **Posts:**
  - **Note:** just words: the caption group on its own, with the words in grey (Figma 92:262).
  - **Song:** paste a Spotify or Apple Music share link to show the title, artist and artwork, with a small cover beside the title or a large one above it (picked when posting). Tapping it opens the song in its app. Lyrics cards are designed (Figma 92:197) but not built.
  - **Photos:** up to 10 from the library, or one from the camera, swiped through at the first one's shape (between 4:5 and 1.91:1, as on Instagram). Resized on the device and stored encrypted inside the post. A photo post can have a location, typed in (shown above the photos); searching places like Instagram is for later.
  - Every post ends with a caption (Figma 92:162): its words, the time it was posted, and ⋮ (or hold the post) to edit its words or delete it.
- **Looking back** (the calendar), two views, switched from the bottom:
  - **Month:** a calendar a month per page. Days with posts show a cover (photo, song artwork or words) with the date on it.
  - **Songs:** every song posted, newest first, as covers stacked up and to the right. Scroll to bring older ones forward. Tap the front one to open it.
- **Earlier entries** (day boards from before posts) are turned into posts on their days. Stamps and captions are gone for now.

### Later
_Written before the move to posts (v2); the capture and looking-back ideas still apply._

The problem today: every day starts as a blank canvas, and building it (adding, sizing and placing each thing) is a design task repeated daily. The canvas should be where you make a day your own, not the cost of recording it.

**Capturing: the app drafts the day, you edit it**
- **Evening draft.** Pull in today's photos (by date taken), songs played, weather and places into a proposed board; keep or drop each, add a note. Runs on the device, so it fits E2EE.
- **Auto layout.** Sizes come from the content (photo shape, note length), arranged with a few templates. Dragging and resizing become optional polish.
- **Capture during the day.** A share extension (send a song from Spotify or a photo from Photos straight into today), adding several photos at once, and a Home or Lock Screen widget for a quick note.
- **One evening reminder** that opens the draft, so the habit is a 30-second ritual.

**Looking back: by memories, not by data type**
- **On this day.** Resurface past entries; a reason to open the app daily, and cheap to build.
- **Monthly recaps.** A generated, shareable recap: the month's soundtrack, a photo collage, weather and notes.
- **One zoomable timeline** in place of the three tabs: pinch from day to week to month to year, each day as its cover.
- **Songs as the backbone.** Previews that play while browsing the album stack, or a song of the month.

**Costs:** auto-import needs native modules and a development build (no Expo Go). Spotify's recently played needs Spotify sign-in, and Apple Music's needs MusicKit. Weather sends a location to a weather service, the one place data would leave the device.

**Suggested order:** evening draft (photos + songs) with auto layout, then the share extension, then On this day. Fold the calendar tabs into the timeline later.

**Open:** do people journal in one evening sitting, or add things through the day? The first makes the draft the core; the second makes quick capture the core.

## Open questions
- **Password / key recovery.** With E2EE, a forgotten password can mean lost entries. Options: a recovery key shown at signup, or recovery through a trusted device.
- **Search.** The server can't search encrypted entries, so search has to run on the device.
- **Media.** If photos or audio are supported, they need to be encrypted too.
- **Server-side features.** Anything that has to read entry content on the server (e.g. AI prompts or insights) would need to run on the device or be an explicit opt-in.
