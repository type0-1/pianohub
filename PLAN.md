# PianoHub — App Plan

Dec 3, 2026 · @Samson
Live doc (with interactive architecture diagram): https://claude.ai/artifact/3GzF2g24LmjLz1FKSd5Sqi

## Overview

PianoHub is a small web app for three friends learning piano together on a Casio CT-S1 and a Yamaha NP15, built around one shared insight: **both keyboards output real USB-MIDI**, so the app can read exact pitch, velocity, and timing from the hardware instead of guessing notes from a microphone like most consumer piano apps do.

The three of us want different starting points:

| Person | Starting goal |
| --- | --- |
| Samson | Fundamentals: hand/finger placement, reading sheet music, finger independence, chord inversions, musical phrasing |
| Friend A | Memorize songs by ear first, learn to read music later |
| Friend B | Same as Friend A |

Rather than building two apps, PianoHub runs one shared MIDI-accuracy engine under two selectable lesson modes (reading-first, memorize-first), so both tracks benefit from the same real-time feedback and progress system, and the ear-first learners can graduate into reading mode later without switching tools.

## Features

### Shared engine (both tracks depend on this)

- Live MIDI capture from either keyboard over USB (note-on/off, velocity, timestamp) via the Web MIDI API
- Real-time note matching: compares incoming notes against a lesson's expected sequence and scores pitch correctness, timing (early/late/on-time), and dynamics
- One lesson/song data format (target MIDI sequence + metadata) consumed by both renderers below
- Separate accounts: each person has their own login and fully isolated progress history, accuracy %, and timing score — nothing is shared between accounts except what surfaces on the leaderboard below
- Gamification layer: streaks, points, levels — applied identically to both tracks, since this is what the research shows drives daily practice regardless of teaching philosophy

### Reading-first mode (Samson)

- Grand staff notation rendering (treble + bass), synced playback cursor
- Hand/finger-position drills with on-screen finger numbers
- Finger independence exercises (5-finger patterns, Hanon-style sequences)
- Scales and chord inversion drills with on-staff labeling
- Theory call-outs tied to lesson content: intervals, inversions, phrasing/dynamics ("meaning of the music")

Reference: the labelled keyboard diagram in `reference_images/image.png` (white key letters, black-key enharmonic pairs like C#/Db) is the basis for an interactive keyboard map used in onboarding and early note-reading lessons — it highlights live as MIDI notes come in, tying note names directly to physical keys.

### Memorize-first mode (Friend A & B)

- Falling-notes / piano-roll visualization (Synthesia-style), no notation required up front
- Listen-and-replay call-and-response drills
- Per-song "reveal the staff" toggle — once a piece is memorized, optionally show its notation so the transition into reading happens gradually, per-song, without switching apps

Reference: `reference_images/Screenshot 2026-12-03 at 22.14.45.png` (Clavier) sets the visual bar for this mode — colour-graded falling blocks, a glow/spark burst exactly on a correct hit (driven by the matching engine's real-time feedback, not just decoration), and an ambient scene behind the keys. Hand overlays are a nice-to-have, not required for v1.

### Social / group features

- Simple shared song library all three can pull from
- Leaderboard: a friendly competitive ranking across the three accounts, using a normalized points score (not raw accuracy) so the reading and memorize tracks compare fairly — see the scoring section below for how points are computed

## Technical architecture

**Platform decision**: plain web app (installable as a PWA), no Electron/Tauri wrapper. Practice happens on Windows laptops in Chrome/Edge, which support the Web MIDI API natively — the only browser gap is Safari/iOS, which isn't a target device here. Development happens on a MacBook, tested in Chrome.

**Frontend**: React, built as an installable PWA (manifest + service worker) so Chrome/Edge offer an "Install" button and lesson content works offline.

**Notation rendering & content sourcing**: no custom authoring tool is needed. Sheet music (songs, scales, Hanon-style exercises) is pulled as existing MusicXML/MIDI files from public sources (IMSLP, MuseScore's open scores, etc. — sticking to public-domain or freely licensed pieces) rather than hand-built or generated. OpenSheetMusicDisplay renders that MusicXML directly for the reading track, matching the arranged-score look in `reference_images/image copy.png` ("Golden Hour"). The same parsed file also drives the falling-notes renderer and the matching engine's expected-note timeline — one parse step produces all three, so there's no separate content-generation pipeline to build.

**MIDI layer**: `navigator.requestMIDIAccess()` directly in the browser. Both keyboards are class-compliant USB-MIDI, so plugging in over USB just works with no drivers — delivering exact note-on/off, velocity, and timestamp data.

**Core matching engine**: a lesson is defined as a sequence of expected note events (pitch + timing window + optional velocity target). At runtime, incoming MIDI events are diffed against that sequence, emitting per-note results (correct / early / late / wrong-pitch / missed). This one engine is the sole source of truth consumed by both lesson renderers and the progress/gamification layer.

**Backend**: a small Node API (Fastify) backed by Postgres (via Drizzle ORM) for user profiles, lesson/song content, and progress history. Authentication via better-auth (email/password or passkey — simple is fine for a 3-person app). Hosting on Vercel for the frontend + a small managed Postgres instance (e.g. Vercel Postgres/Neon).

**Data model (minimal)**:

- `users` (id, name, auth fields)
- `lessons` (id, title, mode: reading | memorize, target_midi_sequence, metadata)
- `progress` (user_id, lesson_id, accuracy, timing_score, completed_at)
- `streaks` (user_id, current_streak, last_practiced_at)

**Architecture flow** (keyboard → storage):

```
CT-S1 / NP15 (USB-MIDI)
        │
        ▼
Browser (Web MIDI API)
        │
        ▼
MIDI matching engine  ──┬──────────────┬───────────────────┐
                        ▼              ▼                    ▼
          Reading mode (staff)   Memorize mode (falling)   Progress + streaks
                                                               │
                                                               ▼
                                                     Backend API (Fastify)
                                                               │
                                                               ▼
                                                     Postgres (Drizzle ORM)
```

The keyboard and browser layer, matching engine, and both lesson renderers all run client-side; only completed progress crosses the network to the backend and database.

### Note-matching & accuracy engine (how "correct" gets decided)

This is the piece both tracks and the leaderboard depend on, so it needs to be precise, not hand-wavy.

**Shared clock**: lesson playback and MIDI comparison run off the same clock — the Web Audio API's `AudioContext.currentTime`, not `Date.now()`/`setTimeout` — so there's no drift between two independent timers blurring what "on time" means.

**Expected note format**: each lesson is a list of `{ pitch (exact MIDI number, octave included), startTime, duration, chordGroup?, targetVelocity? }`, derived automatically by parsing the sourced MusicXML/MIDI file — note pitch/duration plus tempo gives `startTime`, and notes sharing an onset become a `chordGroup`. Nothing here is hand-authored per lesson.

**Matching algorithm**:

1. Incoming note-on events are matched to the nearest *unmatched* expected note of the same pitch inside a tolerance window (default ±150ms; tighter for advanced/sight-reading lessons).
2. A match's timing score decays linearly from 1.0 at the exact target time to 0 at the window's edge — timing is graded, not binary pass/fail.
3. An expected note with no match once its window closes is scored "missed."
4. An incoming note with no nearby expected note of that pitch is logged as "extra" — it doesn't fail the lesson outright (hands slip, the sustain pedal rings notes over), but extra notes past a small tolerance count accumulate a penalty, so mashing keys can't fake a pass.
5. Chords need every note in a `chordGroup` matched to count as hit; a partial chord gets partial credit proportional to what landed.
6. Duplicate note-on messages on the same pitch within ~15ms are debounced (key-contact bounce from the hardware), so bounce doesn't register as an extra note.

**Per-lesson score**: the average of `pitch_match × timing_score` across all expected notes, minus the extra-note penalty, optionally weighted by `targetVelocity` match on lessons that grade dynamics. A lesson counts as completed once this clears a pass threshold — stricter on the reading track (closer to Piano Marvel's rigor, matching the goal of real reading/theory accuracy) and more forgiving on the memorize track (closer to Simply Piano's leniency, matching the goal of finishing songs and staying motivated).

**Leaderboard fairness**: because the two tracks aren't equally hard, the leaderboard ranks a normalized points score rather than raw accuracy:

```
points = accuracy_score × timing_score × difficulty_weight × streak_multiplier
```

`difficulty_weight` is set per lesson by whoever authors it; `streak_multiplier` gives a small bonus for consecutive practice days. This keeps a beginner memorize-track song from being weighed directly against a harder reading-track sight-reading drill, and rewards consistency over sheer volume. The leaderboard is computed on the fly from `progress` + `streaks` — no separate table needed.

## Security

The app will be reachable on the public internet (so any of us can practice from anywhere), but it only needs to serve the three of us — so the biggest win is shrinking the attack surface rather than building enterprise-grade defenses.

**Access control**: invite-only signup, no open registration. Sessions and password hashing handled by better-auth rather than hand-rolled auth. Optional passkey support later.

| Risk | Mitigation |
| --- | --- |
| SQL injection | Drizzle ORM's parameterized queries everywhere; no raw string-built SQL |
| XSS | React's default output escaping; no `dangerouslySetInnerHTML`; strict Content-Security-Policy header |
| CSRF | SameSite=strict session cookies; CSRF token on state-changing requests |
| Open/public signup abuse | Invite-only accounts; no public registration endpoint |
| Brute-force login / API abuse | Rate limiting on auth and API routes |
| Leaked secrets (DB URL, auth keys) | Secrets only in Vercel environment variables, never committed; automated secret-scanning on every commit |
| Vulnerable dependencies | Automated dependency updates + CI scan on every PR (GitHub Actions) |
| Insecure transport | HTTPS enforced end-to-end (default on Vercel) |
| Cross-origin API abuse | CORS locked to the app's own origin |
| Vulnerabilities introduced while building | `security-guidance` plugin reviews every AI-generated diff as we go; `claude-security` runs a deeper scan before each deploy |

Both security plugins above are now enabled for this project specifically so they're active for the whole build, not just a one-time audit at the end.

## UI/UX: responsive, efficient, and nice to use

**Responsive layout**: the main practice view is desktop-first (laptop + USB keyboard is the real use case), but the lesson library, progress dashboard, and friends' comparison view should work on a phone too, since you'll check streaks/progress away from the piano. Flexbox/grid layout, no fixed pixel widths, touch-friendly tap targets on mobile.

**Efficiency**: MIDI timing feedback has to feel instant — target under ~20ms from key press to visual feedback. That means:

- The matching engine and note renderers run entirely client-side (no network round-trip during play)
- Canvas (not DOM nodes) for the falling-notes renderer, since it redraws every frame
- VexFlow's SVG rendering for the staff view is fine since it only re-renders on note change, not every frame
- Lesson/song assets lazy-loaded per lesson, not bundled all at once

**Visual design**: clean, uncluttered practice screen — the falling notes / staff view needs to be the dominant visual element with minimal chrome around it so it doesn't distract mid-practice. Dark mode matters here specifically because you'll be looking at a screen next to a keyboard, often in dimmer lighting.

The `interfaces` plugin (better-ui, better-layout, better-accessibility, better-typography) is already active for this project and should be used to review the actual UI once built, rather than guessed at here.

## Build roadmap

1. **MIDI engine prototype** — prove live note-matching feedback works against both real keyboards before any UI is built.
2. **One lesson per mode** — parse one existing MusicXML/MIDI file (e.g. a public-domain Hanon exercise) into the shared lesson format and confirm it drives both a reading-mode and a falling-notes render end to end.
3. **Accounts, progress, and streaks** — better-auth login, Postgres-backed progress history, streak/points layer across both modes.
4. **Theory content** — intervals, chord inversions, phrasing call-outs layered onto the reading track.
5. **PWA polish + install flow, friends' progress view** — manifest/service worker, offline lesson caching, the lightweight group comparison view.
6. **Security pass before going live** — run `claude-security`'s deep scan, lock down invite-only signup, confirm rate limiting and CSP are in place before sharing the URL with friends.
