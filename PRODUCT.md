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
Each day is one journal entry, and an entry is a **canvas of widgets** rather than a page of text. A song, a few photos and a short note together make a picture of the day.

The look and feel copies the iPhone: the day screen is modeled on the iOS **Today View** (the widgets-only screen you get by swiping right on the Home Screen). It has a date header over a dark canvas. Unlike iOS, widgets can sit at any height: they snap to the two columns across, but go anywhere down (never overlapping, with a little space between), and the board extends down as far as it's used. Editing works like the Home Screen: hold anywhere to make the widgets jiggle, drag to move (it drops into the nearest column, where it's let go or the nearest spot with room), drag the corner handle to resize, use the badge to remove, and use "+" to fan out what can be added: cards on a curve along the bottom of the screen that spin when swiped.

## Features
### MVP
- **One canvas per day.** The app opens on today. Past days are in the calendar.
- **Two pages, no history.** The day and the calendar sit side by side; swipe between them (calendar on the right) or use the calendar button. Tapping a day in the calendar slides back to the day page showing it. There are no back buttons: wherever you go is where you are. Months in the calendar page vertically, newest at the bottom. Settings opens as a sheet with Done.
- **Looking back** (the calendar button), three views, switched from the bottom:
  - **Month:** a calendar a month per page. Days with an entry show a cover (photo, song artwork or note) with the date on it.
  - **All boards:** every day's board, newest first, joined into one long board that scrolls. Each keeps its own layout. The date of the board at the top shows in the header.
  - **Songs:** every song added, newest first, as covers stacked up and to the right. Scroll to bring older ones forward. Tap the front one to open it.
- **Widget sizes** (iPhone 16 Pro): xs 167×60 (songs only), small 167×167 (square), medium 346×137, large 346×346 (square). xs and small take half a row. 12pt gap, 16pt corners.
- **Edit mode:** hold to jiggle, drag to rearrange, remove badge, resize handle, "+" and Done.
- **Add fan:** "+" fans out cards (Note, Song, Photo, Camera, then the stickers: Stamp, Caption) along a curve at the bottom of the screen. Swipe to spin it, tap a card to add. New widgets start at a default size (note medium, song medium, photo small) and can be resized from the corner. Stamps are always small.
- **Widgets:**
  - **Note:** text, typed straight into the widget (tap it to bring up the keyboard). While typing, a button next to Done hides or shows its box; without it, the text sits straight on the board (with a dashed outline while editing).
  - **Photo:** from the photo library, resized on the device and stored encrypted inside the day's entry.
  - **Stamp:** a photo (library or camera) framed as a postage stamp on off-white paper, the height of a small widget. It floats like a sticker: it stays where it's dropped, on top of other widgets, Across, it can't hang more than 10pt past the sides of the grid; down, it can go anywhere, and the day grows to fit.
  - **Caption:** a sticker. One line of Fragment Mono, up to 40 characters, on a square-cornered white or black strip that fits the text (the button next to Done switches the color). It floats like a stamp. An empty caption is removed when the keyboard closes.
  - **Song:** paste a Spotify or Apple Music share link to show the title, artist and artwork. Tapping it opens the same link prompt to change it, without the open-app buttons.

### Later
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
