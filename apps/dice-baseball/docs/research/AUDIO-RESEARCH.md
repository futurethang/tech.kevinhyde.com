# Audio research: the best possible sound for Dice Baseball

*Researched 7 December 2026. Prices, models and terms in this field change
month to month: re-check anything marked ⚠ before spending money.*

Read with [SOUND-CUE-SHEET.md](../SOUND-CUE-SHEET.md) (the 35 cues) and
[GAME-FEEL.md](../GAME-FEEL.md) §8. Both are on PR #56 until it merges. This is
research only: no game code changed.

---

## Recommendation

**Use a different source for each kind of sound, own every file outright, and
add variety at runtime. Don't buy a voice or sound you pay for on every play.**

1. **Crowd, umpire, horn, fireworks, mitt and ball: generate them once with
   ElevenLabs Sound Effects v3, on a paid plan for one month (about $22).**
   - It is the strongest model for crowd and voice-like sounds.
   - Generate 6–12 takes per cue and keep the best 4–6.
   - Use **Stable Audio 3 Small** (open weights, about $0.02 a clip on fal) for
     cheap extra takes of the short impacts.
   - Mix in **CC0 recordings** from Freesound and Kenney where they sound better.
2. **Organ: keep it live, and make it better.**
   - Upgrade `organ.ts` to an additive tonewheel organ (nine drawbars and a
     Leslie speaker effect).
   - Every stinger becomes original note data with randomized voicings, fills
     and tempo, so no two games sound the same.
   - This costs no download and no licence, and no AI-melody risk.
3. **Announcer and PA: pre-generate a bank with an original ElevenLabs Voice
   Design voice, then join a fixed phrase to a name clip.**
   - The phrases carry no names: about 60 phrases × 3 excitement levels × 2–3
     takes.
   - Each name is a separate clip in three deliveries: the PA's full name, a calm
     last name, and a shouted last name.
   - Name clips are generated on first use by the serverless function, which only
     accepts player IDs that exist in the player database, then stored for
     good.
   - The whole league costs about **$10–20 to voice, once**.
   - The browser's speech voice stays as the fallback.
4. **Keep these as live synthesis:** `reel.tick`, `total.pop`, `chime.run`,
   `heartbeat`, `ui.tap`, `reel.tease`. They are tiny, pitched, heard dozens of
   times a game, and already work. A recording adds nothing but download size.
5. **Make the engine vary everything.**
   - Several takes per cue, never the same take twice in a row.
   - ±1 semitone of pitch and ±2 dB of level on every sample.
   - A crowd bed built from 3 loops crossfaded by tension, with random claps,
     whistles and shouts.
   - The announcer on its own Web Audio bus, so ducking is timed exactly.
6. **Ship AAC in `.m4a`, mono at 64–96 kbps.**
   - Load about 600 KB of core sounds when audio unlocks and the rest when needed.
   - Cache everything with hashed filenames and `immutable` headers.

**Cost:** about **$40–80 one time**, then about **$0–5 a month** at 1,000
players. The only real monthly line is hosting, which the game pays anyway. If
the game makes money, Vercel's Hobby plan is not allowed (see Risks).

**Two licence problems in the current docs:**
- "Charge!" is **not confirmed public domain**: it was written in 1946 and
  its copyright may have been renewed.
- "Take Me Out to the Ball Game" is public domain in the **US only**: in the EU
  it is still protected until 2030.

See [Risks](#risks).

---

## 1. Options table

Prices are in USD.

| Option | Good for | Quality notes | Licence | Price | Time to generate or play | Work to adopt |
|---|---|---|---|---|---|---|
| **ElevenLabs SFX v3** (launched 2 Nov 2026) | Crowd, umpire, chants, horn, fireworks, mitt | Best for crowds and vocal sounds; claimed to clip less on chimes and whistles (vendor claim). Length 0.5–30 s; `prompt_influence` trades accuracy for variety; no seed | Paid plans: commercial use, games listed as allowed. You can't sell the raw files as a library. Free plan: no commercial use | 200 credits a clip (40 credits/s with a set length). Starter $6/mo = 30k credits; Creator $22/mo = 121k. Via fal: $0.002/s | 2–4 s a clip (reseller figure) | Low |
| **ElevenLabs SFX v2** | Seamless crowd loops (`loop: true`) | As v3, a bit older | As v3 | As v3 | As v3 | Low. ⚠ **Removed 1 Mar 2027** |
| **Stable Audio 3 Small SFX** (open weights, 20 May 2026) | Cheap batches of bat, mitt, dice and stamp takes | Good for Foley-type sounds; no independent review of crowds yet. Has seed, negative prompt, up to 120 s | Stability Community License: free commercial use under $1M revenue a year; you own the output | fal $0.0206 a clip, or free on your own Mac (MLX version) | Under 2 s on a server GPU; "a few seconds" on an M4 MacBook | Low to medium |
| **Stable Audio 2.5 / 3.0 Large** (Stability API) | Longer beds, music stingers | Higher quality, longer output | Commercial use via the API | $0.08 a call (since 23 Oct 2026) | Seconds | Low |
| **Adobe Firefly sound effects** (generally available 20 Aug 2026) | Sounds timed to a reference recording | Several takes per run | Marketed as "commercially safe" | Generative credits; ⚠ cost per sound not found | n/a | Low; needs an Adobe account |
| MMAudio, AudioGen, TangoFlux, AudioLDM2, Sony Woosh | None | n/a | **Non-commercial weights: can't use** | n/a | n/a | n/a |
| **Freesound CC0** | Real bat cracks, crowds, umpire calls | Real and varied, but uneven; stadium recordings can catch PA music | CC0: anything goes. CC-BY: credit required. **Exclude NC and Sampling+** | Free | n/a | Medium: search, trim, clean |
| **Kenney** (Casino Audio, Interface Sounds) | Dice, UI | Clean, game-ready | CC0 | Free | n/a | Very low |
| **Pixabay / Sonniss GDC bundles** | Fill gaps | Varies; Sonniss is professional quality | Commercial use, no credit; the files may not be passed on as loose files | Free | n/a | Medium |
| **A Sound Effect: "Championship Baseball Crowds"** | Ready-made, professional crowds | Recorded at real games | Commercial use, but **forbids "separate accessible stems"**. A web game's audio files can be downloaded, so ask the vendor first | $115 | n/a | Low, once cleared |
| **Pro Sound Effects** (holds the commercial rights to the BBC library) | Archive ambience | Broadcast quality | Game use covered | ⚠ price not found | n/a | Medium |
| **BBC Sound Effects (RemArc)** | Not for us | n/a | Personal, educational or research use only | n/a | n/a | n/a |
| **Live Web Audio synthesis** (current) | Ticks, pops, chimes, heartbeat, organ | Fine for small UI sounds; thin for crowd and bat | Ours | Free | 0 ms, no download | Already done |
| **Additive tonewheel organ from note data** | All organ cues | Can sound convincingly like a Hammond with drawbars, Leslie and key click | Ours | Free | 0 ms, ~0 KB | Medium (about 2 days) |
| **FluidR3 GM drawbar organ samples** | A sampled organ instead | Decent General MIDI organ | CC-BY 3.0 (credit required) | Free | ~0.4–0.55 MB | Low with `smplr` |
| **ElevenLabs Eleven Music** | Generated stingers, if wanted | Good; trained on licensed music | Indie games allowed under $500k lifetime revenue | 30 download-minutes on Starter | Seconds | Low |
| **Suno / Udio / MusicGen** | Not for us | n/a | Suno: Pro plan only, and outputs may not be unique. Udio: downloads disabled. MusicGen: non-commercial | n/a | n/a | n/a |
| **ElevenLabs TTS v3 / v4 + Voice Design** | Booth announcer and PA | Audio tags (`[excited]`, `[shouts]`); pronunciation dictionaries (IPA and alias rules) | Paid-plan output usable commercially "indefinitely"; Voice Design voices are original | $0.08 per 1k characters (v3/v4); $0.04 (Flash/Turbo) | 75–280 ms to first audio | Medium |
| **Azure Neural HD TTS** | Second-choice announcer | SSML styles: `excited`, `shouting` | Commercial use; Microsoft publishes disclosure guidance | 0.5M characters free a month; ⚠ USD price not shown | Not confirmed | Medium |
| **Google Gemini TTS / Chirp 3 HD** | Second choice | Style prompts; pronunciation control is weak (X-SAMPA, reported not to work) | Google Cloud terms | Chirp 3 HD $30 per 1M characters, 1M free a month | Not confirmed | Medium |
| **OpenAI gpt-4o-mini-tts** | **Avoid** | Good steering by instructions | Requires telling users the voice is AI | ⚠ **Shuts down 6 Jan 2027** | n/a | n/a |
| **Kokoro-82M** (open, Apache-2.0) | Free fallback; runs in the browser | Clean but not very expressive | Apache-2.0 | Free | Runs on the device (WebGPU/WASM) | Medium |
| **Dia / Orpheus** (open, Apache-2.0) | Free offline bank with emotion | Expressive; needs a GPU | Apache-2.0 (Orpheus also falls under Llama's licence) | Free + GPU time | Offline | High |
| **Web Speech API** (current) | Fallback only | Robotic; voice differs by device; can't go through Web Audio | n/a | Free | Instant | Already done |

Gone or going: PlayHT (closed in 2025), Hume Octave TTS (closed 13 Nov 2026),
LMNT (shut down), OpenAI's speech endpoint models (retired 6 Jan 2027),
Chatterbox (no longer maintained since Aug 2026). In 18 months, four of the
voice vendors a team might have picked have disappeared. That is the main
reason to **own the generated files** and not stream speech from an API
during play.

---

## 2. Recommended source for each cue group

| Group | Cues | Source | Why |
|---|---|---|---|
| **Crowd** | `crowd.cheer`, `crowd.roar`, `crowd.groan`, `crowd.ohh`, `crowd.letsGo`, the bed | **ElevenLabs SFX v3** for reactions, 8–12 takes each, keep 4–6. Bed: 3 loops (murmur, buzz, on its feet), 20–30 s each. Make them with v2 `loop: true` before 1 Mar 2027, or crossfade them yourself. Add a pool of 20–30 one-shot "sprinkles" (single claps, whistles, "let's go!", "c'mon!") | Crowds are where synthesis sounds most fake and generation is strongest. Generated crowds never contain a real PA, a real song or a team name, which real stadium recordings often do. `crowd.letsGo` must have the exact clap pattern: generate several, keep the ones that match, or record 5–10 friends (cheap, unique, clearly ours) |
| **Bat and ball** | `bat.crack`, `bat.crackBig`, `bat.tock`, `mitt.pop`, `ball.whoosh`, `throw.zip` | **CC0 recordings first** (Freesound: e.g. bowlingballout/860786, hashtagsmcgee/851452, martinimeniscus/162886, all ⚠ to re-check), then **Stable Audio 3 Small** for more takes, then ElevenLabs v3 if both fall short. Build `bat.crackBig` in layers: a crack sample plus the engine's stadium reverb plus a low thump | A real wooden crack is the single most important sound in the game. Short impacts are easy to judge by ear, so batches of cheap takes work well. Whooshes and zips could also stay synthesized: filtered noise is fine for them |
| **Umpire** | `ump.strike3`, `ump.safe` | **ElevenLabs SFX v3** (a "wordless bark" works well) or a TTS shout from a *third* Voice Design voice. Or record yourself: it costs nothing and is clearly yours. Keep 4–6 takes | It needs a vocal character. Any made-up umpire voice is fine; just never prompt for a real umpire |
| **Organ and fanfares** | All 9 `organ.*` cues, `horn.homer` | **Live additive tonewheel organ** playing **original note data**. Each cue is a small set of phrases plus random choices: voicing, inversion, passing tones, ±4% tempo, swing amount, drawbar preset, Leslie speed. `organ.stretch` plays "Take Me Out" from the 1908 score (see Risks). `horn.homer`: generated horn (ElevenLabs v3), or synthesized brass with a low-pass sweep | Endless variety at no download cost, nothing to license, and no chance of an AI copying a melody (raw generated music is also probably not copyrightable: US Copyright Office, 29 Jan 2025). If the synth still sounds thin after a day's work, swap in **FluidR3 drawbar organ samples** (CC-BY) with `smplr`, driven by the same note data (~0.5 MB) |
| **Announcer and PA** | `voice.ts`: booth lines and PA walk-ups | **ElevenLabs v3** with two original **Voice Design** voices: a warm play-by-play voice and a slow, booming PA. Pre-generated phrases plus name clips (§5). The PA's stadium echo is added by the engine's reverb send, not generated | Audio tags cover the three excitement levels. Pronunciation dictionaries cover names. Once generated the files are ours, so a vendor shutting down doesn't touch the game |
| **Big moments** | `fireworks` | ElevenLabs v3 (3–4 takes), or CC0 recordings | Generated or recorded both work; a model makes the stereo spread easy |
| **Dice and reels** | `dice.rattle`, `dice.throw`, `reel.stop`; synth for `reel.tick`, `reel.tease`, `total.pop` | **Kenney Casino Audio** (CC0, 12 dice sounds) cut into grains for `dice.rattle`; a recorded or Stable Audio clunk for `reel.stop`. Keep the tick, tease and pop as synthesis | Dice in a cup need real recordings to sound tactile. The tick must not tire the ear and the pop is pitched, so synthesis wins for both |
| **Pay-out** | `chime.run`, `score.flip`, `stamp.thud`, `heartbeat` | Synth for `chime.run` and `heartbeat`; a recorded or Kenney clip for `score.flip` and `stamp.thud` | Chimes have to sit on the C-major pentatonic scale, which synthesis does perfectly |
| **Interface** | `ui.tap` | Keep the synth, or use Kenney Interface Sounds (CC0) | Tiny either way |

The engine change behind all of this: `SAMPLE_OVERRIDES` becomes
`Partial<Record<CueId, string | string[]>>`. For a list, the engine plays one
take chosen by a shuffle bag, so the same take never plays twice in a row.

---

## 3. Runtime: live and different every game

### Variety

- **Several takes:** 4–6 for each common cue, 2–3 for rare ones. Use a shuffle
  bag per cue.
- **Small random changes on every sample:**
  - `playbackRate` 2^(±0.8 st/12), skipped for the pitched cues
    (`total.pop` and `chime.run` already get their pitch from the director);
  - gain ±2 dB;
  - start delay 0–15 ms on crowd and organ cues, never on contact cues (the
    director's timing must hold);
  - pan ±0.2 for crowd sprinkles.
- **Layering:** `bat.crackBig` = crack take + random low "thump" (synth) +
  stadium reverb send. `crowd.roar` = roar take + 2–4 random sprinkles in the
  first second. Two random takes in a row give endless combinations.
- **Randomness is presentation only.** Sound may use `Math.random`; the
  honesty rules (H1–H4) are about facts on screen, and nothing about the sound
  touches them. The commentary text stays seeded, so replays read the same.

### The crowd bed follows tension

- There are three loops (murmur, buzz, on its feet), all playing, each with its
  own gain.
- `tensionFor()` level 0–3 and the crowd meter set the target mix.
- Crossfade over 1–2 s with `setTargetAtTime`.
- A random scheduler fires sprinkles every 2–8 s. It fires more often as tension
  rises, and goes quiet for 1.5 s after a groan.
- At tension 3, `heartbeat` (synth) sits under the bed.
- Decoded memory: 3 loops × 25 s mono at 48 kHz is about 14 MB. That is fine,
  but keep the loops mono. Spread them into stereo with two slightly offset,
  panned players.

### Ducking the announcer

- Today, speech synthesis can't pass through Web Audio, so `voice.ts` ducks on
  `onstart` and `onend`, and those events often come late.
- With announcer files, add a fourth **`voice` bus**. When a line is scheduled,
  its length is known, so the duck can be scheduled exactly:
  - crowd down to 0.45, or 0.7 for excitement 2;
  - music down 6 dB;
  - starting 50 ms before the line and recovering 150 ms after it.
- A short high-pass and a little reverb send on the PA voice makes it sound like
  it's in the stadium without generating that into the file.

### Keep as live synthesis

`reel.tick`, `reel.tease` (its length changes from 0.7 to 1.3 s), `total.pop`,
`chime.run`, `heartbeat`, `ui.tap`, the organ, and every cue's fallback.
Keeping a synth fallback per cue means a failed download is never silent.

### iOS specifics

- **Audio starts only after a tap.** The engine already handles this.
- **The silent switch mutes Web Audio.** Safari 16.4+ has
  `navigator.audioSession.type`.
  - The default, `ambient`, obeys the switch and lets the player's own music
    keep playing. That is the right default for a game.
  - Setting `playback` plays through the switch but stops their music.
  - **Recommendation:** keep `ambient`, and show a one-time hint ("Switch off
    silent mode to hear the park") the first time sound is On but the switch
    seems to mute it. A switch you can't detect could also be an opt-in
    setting.
  - Chrome doesn't have the API, and MDN (19 Aug 2026) still marks it
    experimental.

---

## 4. Pipeline

### 1. Generate

- Add `scripts/sfx/generate.ts`, run on a developer machine, never in CI. It:
  - reads `fx/audio/cueSheet.ts`, so the prompts come from one source;
  - calls the chosen API N times per cue;
  - writes `audio-raw/<cueId>/<source>-<n>.wav`.
- Keep `audio-raw/` **out of git**, or in a private bucket.
- Store a `takes.json` beside the files with source, model, prompt, seed and
  date: it is the licence record.

### 2. Clean

ffmpeg, per take:

- **Trim the start.** `silenceremove=start_periods=1:start_threshold=-50dB`.
  The cue sheet requires no lead-in silence.
- **Fade** the tail.
- **Make mono**, except crowd, roar and fireworks.

### 3. Even out loudness

- **Beds and loops:** `ffmpeg-normalize` (EBU R128, two-pass) to −20 LUFS
  integrated, −1 dBTP.
- **Short sounds under ~3 s:** loudnorm's measurement is unreliable at that
  length (ffmpeg ticket #6071). Normalize by **peak to −1 dBFS**, as the cue
  sheet already says, then set relative levels by ear in the FX Lab.
- loudnorm resamples to 192 kHz inside, so add `-ar 48000` on output.

### 4. Compress

| Format | iOS Safari support |
|---|---|
| AAC `.m4a` | Every version |
| MP3 | Every version |
| Opus in WebM | Fully only from iOS 18.4; partial from 17.4 with a known bug |
| Ogg | Only from iOS 18.4 |

caniuse, fetched 7 Dec 2026.

- **Ship AAC-LC `.m4a`:** 64 kbps mono for most cues, 96 kbps stereo for crowd
  and fireworks. It works on every target, and a typical cue is 5–30 KB.
- Opus/WebM is about 30% smaller. Add it as a second format chosen with
  `canPlayType` only if download size ever matters.
- **Loops:** AAC and MP3 add encoder priming samples, which click on
  `loop = true`. After decoding, set `loopStart`/`loopEnd` to skip them, or ship
  the three bed loops as FLAC (iOS 11+).

### 5. Name, load and cache

- Use hashed names: `sfx/<cueId>.<n>.<hash>.m4a`.
- Have the generate script write `sfx/manifest.json` (cue → list of files), so
  `SAMPLE_OVERRIDES` stops being written by hand.
- **Load in groups:**
  - **core** at unlock, about 600 KB: dice, contact, crowd reactions, the bed;
  - **moments** after the first pitch: horn, fireworks, umpire;
  - **voice** per batter: prefetch the current and on-deck batters' name clips.
- Replace the engine's one-at-a-time `loadSamples` loop with
  `Promise.all` per group.
- Cache with an `immutable`, one-year header in `vercel.json` on `/sfx/(.*)`.
  `fetch` plus `decodeAudioData` gets full 200 responses, so a plain Cache API
  or Workbox CacheFirst works. The 206 range-request problem only affects
  `<audio>` elements.

### 6. Audition in the FX Lab (`/lab`)

- Each cue's card lists its takes, with Play, Play in context (runs the staged
  moment) and an A/B toggle against the synth.
- Add a **"pin"** checkbox that writes the chosen takes back through a
  dev-only endpoint, or prints JSON to paste into the manifest.
- Show each take's source and licence from `takes.json`.
- Add a **Names** tab that plays every player's three name clips, for fixing
  pronunciation.

### 7. Credits

- Add a `docs/AUDIO-CREDITS.md`, plus a short credits screen in the app, for:
  - CC-BY sounds (Freesound CC-BY, FluidR3 if used);
  - "Announcer voices are AI-generated".

---

## 5. Voice in detail

### The lines

`commentary.ts` has about 20 spoken templates (`voiceCall`, `walkUpCall`)
across three excitement levels, with slots for last name, full name, team name
and field zone. Generating every template for every player is a lot of
characters. Joining a phrase to a name is cheap, and it sounds natural because
the templates already put the name at a phrase boundary ("…GONE! Judge!",
"Now batting… Shohei Ohtani").

### Phrase bank

- About 60 phrases with no names (e.g. "Swing and a drive, deep left…",
  "that ball is outta here!", "Tie ballgame!").
- Each at the excitement levels it needs, 2–3 takes each.
- About 10k characters, so **under $1**.
- Templates that put a name mid-sentence ("Into the gap! ___ into second!")
  get rewritten so the name comes at the end of a phrase. That is a small
  `commentary.ts` change.

### Name bank

- Per player: a PA full name, a calm last name, and a shouted last name, 2
  takes each.
- At ~800 players and ~15 characters a clip, that is about 72k characters, so
  **about $6**.
- Team names: 30 teams × 2 deliveries, under $1.

### Pronunciation

- Use an ElevenLabs pronunciation dictionary with **alias** rules (they work
  on every model) for names that come out wrong (Acuña, Yamamoto, Guerrero…).
  Add IPA rules on v3/v4 where alias spelling isn't enough.
- A human listens to all of them once in the Lab's Names tab.
- ⚠ MLB club media guides publish phonetic spellings; I didn't check their
  availability or terms.

### Pre-generate, or generate during play and cache

- **Phrases:** pre-generate them all, and ship them as static files.
- **Names:** generate on first use, then keep.
  - `/api/voice/name?player=<id>&d=<pa|calm|shout>` looks up the player in the
    database, never takes free text, and checks Supabase Storage (or Vercel
    Blob).
  - If the clip is missing, it calls the TTS API, stores the clip and returns it
    with an `immutable` header.
  - Its total lifetime cost is capped by the roster, about $6–10 a season, and
    no one can use it to make the voice say anything else.
  - Add a per-IP rate limit, and keep the API key in a server-side environment
    variable only.
- **Why not generate full lines live?** Rough figure, my own arithmetic:
  1,000 players × 10 games × 15 lines × 50 characters is about 7.5M characters
  a month, which is **about $600 a month** at v3 prices. It also adds 75–280 ms
  of delay plus network time to every highlight, and stops working when the
  vendor does.

### Excitement

The `VoiceLine.excitement` levels map to v3 audio tags:

| Level | Delivery | Tags |
|---|---|---|
| 0 | calm | (none) |
| 1 | lively | `[excited]` |
| 2 | losing it | `[shouts]` plus "GONE!" capitalization |

Lower the "stability" setting for more range. Pick the takes in the Lab.

### Voice identity and licensing

- Make both voices with **Voice Design** from a description that names no
  person, for example: "warm, slightly gravelly American radio sports
  play-by-play voice, middle-aged, lively". Voice Design voices are random and
  original.
- **Don't use Voice Library voices.** The person who shared one can withdraw it
  after a notice period (Voice Library addendum, 6 Mar 2026).
- Never prompt with a broadcaster's name or catchphrase. ElevenLabs' "No-Go
  Voices" policy (9 Oct 2026) also blocks well-known voices.
- Write original calls; "Get up, get up, gone!" style generic calls are fine.
- Keep the voice IDs and the Voice Design prompt in the repo so the voices can
  be recreated.

### Fallback

- With no clip, or when offline, use the current Web Speech voice.
- The open model Kokoro-82M (Apache-2.0, runs in the browser) could replace it
  later if Web Speech sounds too robotic. It is about 80 MB, so make it opt-in.

---

## 6. Phased plan, quick wins first

| Phase | What | Rough cost | Effort |
|---|---|---|---|
| **0. Engine prep** | Multi-take `SAMPLE_OVERRIDES`, shuffle bag, pitch and gain jitter, grouped parallel loading, `voice` bus, silent-switch hint. No new sounds | $0 | ~1 day |
| **1. Free sounds** | Kenney dice and UI; Freesound CC0 bat crack, tock and mitt; audition in the Lab; credits file | $0 | ~1 day |
| **2. Generated park** | `scripts/sfx` pipeline; ElevenLabs v3 for crowd, umpire, horn and fireworks; Stable Audio 3 Small for impact takes; the three bed loops (**before 1 Mar 2027** if using v2's loop mode); bed that follows tension, plus sprinkles | ElevenLabs Creator, 1 month: $22. fal: about $5–10 | 2–3 days |
| **3. Organ** | Additive tonewheel and Leslie in `organ.ts`; original phrase sets with variation; settle "Charge!" and "Take Me Out" first (Risks) | $0 (FluidR3 fallback is free, CC-BY) | ~2 days |
| **4. Announcer** | Voice Design ×2; phrase bank; `commentary.ts` puts names at phrase ends; name endpoint with storage; Names tab in the Lab | ElevenLabs Starter or Creator, 1 month: $6–22. Bank: about $10–20 | 3–4 days |
| **5. Polish** | Opus second format if needed; real-device tests on iOS 16/17/18; mix pass in the Lab; optional paid crowd pack once its licence is cleared | $0–115 | 1–2 days |

**One-time total:** about **$40–80**, or about $155–195 with the paid crowd
pack.

### Running cost at about 1,000 players a month

Rough estimates, my own arithmetic.

- **Sound effects and organ:** $0 per play. They are static files or synthesis.
- **Audio download:**
  - first visit about 1–3 MB of audio, then cached;
  - 1,000 players × about 3 cold loads × 3 MB is about **9 GB a month**;
  - per-game voice clips about 0.5–1 MB, so about **10 GB a month** at 10
    games per player.
  - Both are well inside Vercel Pro's included bandwidth. ⚠ Check Supabase
    Storage's egress allowance if the name clips are stored there; Vercel Blob
    or plain static files are the alternatives.
- **New names:** a few dollars a month at most, and only when new players are
  added.
- **Hosting:** Vercel Pro at $20 a month is required anyway if the game makes
  money (Risks). Sound adds nothing to it.

---

## Risks

### Licences

- **"Charge!" is not confirmed public domain.**
  - It is credited to Tommy Walker at USC in 1946, and authorship was disputed
    (Bobby Kent sued ASCAP and settled with the Lakers for $3,000).
  - A 1946 work that was registered and renewed is protected until about 2042.
    I couldn't find whether it was.
  - A six-note bugle call may be too short to protect, but that is not settled.
  - **Recommendation:** replace `organ.charge` with an *original* rising
    fanfare, or get a legal opinion first. GAME-FEEL §8 and the cue sheet both
    say "public domain" today, and should be corrected either way.
- **"Take Me Out to the Ball Game"** (Norworth and Von Tilzer, 1908) is public
  domain in the US. In countries that protect a song for the author's life plus
  70 years, which includes the EU, it stays protected until 2030, because
  Norworth died in 1959.
  - Any modern recording or arrangement has its own copyright, so play it from
    the 1908 score.
  - The site is reachable worldwide. Either accept a small risk for a few bars
    of melody, or play an original waltz outside the US until 2030.
- **Real stadium recordings**, even ones marked CC0, often contain PA music,
  organ arrangements and team names: trim them out or skip those recordings.
- **Uploader labels can be wrong.** On Freesound and the Internet Archive,
  check every page, and record the licence in `takes.json`.
- **"Standalone redistribution" clauses.** A web game's files can be
  downloaded.
  - Most licences only forbid selling or sharing the sounds as sounds, but
    A Sound Effect's EULA forbids "separate accessible stems". Get it in
    writing before buying.
  - ElevenLabs and Pixabay ban reselling the raw files, but allow use in a
    product.

### Free tiers and hosting

- **ElevenLabs** Free-plan output is non-commercial. Generate everything on a
  paid month; the rights then last "indefinitely".
- **Stable Audio's** licence is free only under $1M revenue a year.
- **Vercel Hobby** is for non-commercial personal projects only. If the game
  makes money, move to Pro. (⚠ This is from Vercel's fair-use policy as I know
  it; I didn't re-check it today.)

### Voice impersonation

- Never clone or prompt for a real broadcaster or umpire. Use Voice Design
  voices only, and write original calls.
- Keep the Voice Design prompt in the repo as evidence that the voice was
  generated from a description.
- **EU AI Act Article 50** has applied since 2 Aug 2026. Providers must mark AI
  output, and deployers must label deepfakes.
  - An original announcer that imitates nobody is arguably not a deepfake, but
    I couldn't confirm that. Get legal advice if the game is commercial.
  - Either way: keep vendor watermarks and metadata, and say "Announcer voices
    are AI-generated" in the credits.

### Price changes and vendors shutting down

In the last 18 months:

- PlayHT, Hume TTS and LMNT closed.
- OpenAI is retiring its speech models.
- ElevenLabs is dropping SFX v2.
- Udio turned off downloads.
- Google Gemini TTS prices double on 1 Jan 2027.

The plan here avoids depending on any of them:

- **Every sound is a file we own**, generated once.
- **No API runs during play** except the name endpoint, and that has a fallback.
- The pipeline takes the **model as a setting**, so Stable Audio, ElevenLabs or
  an open model can replace one another.
- Every cue keeps its **synth fallback**.

### Lock-in to one vendor

- ElevenLabs is the main vendor for crowd and voice. If it disappears, the
  files we already have keep working.
- For *new* names, the fallback is the Web Speech voice. Azure or Google can
  re-voice the bank in a day, but they sound different, so record the
  Voice Design prompt and keep the voice consistent while you can.

### Memory and download size

- Decoded audio costs 192 KB per second per channel.
- Keep beds mono and under 30 s, and keep stingers as synthesis.
- Watch total decoded memory in the Lab on an older iPhone.

---

## What I couldn't confirm

- Whether ElevenLabs SFX **v3** supports `loop: true`: the changelog and the
  developer blog disagree.
- Whether ElevenLabs Voice Design counts as a "Beta" feature, whose output
  can't be used commercially.
- Adobe Firefly's credit cost per sound (helpx.adobe.com refused access).
- Azure's USD Neural HD price.
- Time to first audio for Gemini, Azure and Polly.
- Stable Audio 3 Small's model card, which needs an account to read; its licence
  and 120 s length come from fal and the paper.
- Whether any Sonniss GDC bundle includes sports or crowd recordings.
- Mixkit's sound-effects licence text.
- Opus pre-skip handling in Safari's `decodeAudioData`: test on a device.
- Whether the "Charge!" copyright was registered and renewed.

### Blocked or failed sites

- zapsplat.com (403).
- opengameart.org (403).
- helpx.adobe.com (403).
- BBC Sound Effects (refused the fetch).
- freesound.org (rate-limited after a few searches, so I didn't find mitt,
  horn or fireworks candidates there).
- The Soundly EULA PDF (couldn't parse it).

### Trying the tools

No free tool that needs no account key also allows commercial use:

- Stable Audio 3's Hugging Face Space needs a free token.
- The MMAudio, TangoFlux and AudioLDM2 Spaces produce non-commercial output.
- ElevenLabs needs an account, and its free output is non-commercial.

So no cues were generated in this session, and no audio is committed.

---

## Sources

All accessed 7 Dec 2026. Dates in brackets are the page's own date, where it
shows one.

**Sound-effect models**

- ElevenLabs SFX v3 changelog [2 Nov 2026]: https://elevenlabs.io/docs/changelog/2026/11/2
- ElevenLabs "SFX v3 for developers" [2 Nov, updated 30 Nov 2026]: https://elevenlabs.io/blog/sfx-v3-for-developers
- ElevenLabs API reference: https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert
- ElevenLabs pricing: https://elevenlabs.io/pricing and https://elevenlabs.io/pricing/api
- ElevenLabs sound-effects terms [9 Oct 2026]: https://elevenlabs.io/sound-effects-terms
- ElevenLabs on publishing generated content: https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform
- Stable Audio 3 announcement [20 May 2026]: https://stability.ai/news-updates/meet-stable-audio-3-the-model-family-built-for-artistic-experimentation-with-open-weight-models
- Stable Audio 3 paper [18 May 2026]: https://arxiv.org/abs/2605.17991
- Stability API pricing: https://docs.stability.ai/pricing
- Stable Audio price cut [23 Oct 2026]: https://www.usagepricing.com/blueprint/activity/stability-ai-2026-10-23-stable-audio-api-price-cut
- Stability Community License [5 Jul 2024]: https://stability.ai/community-license-agreement
- Stable Audio 3 Small SFX on fal: https://fal.ai/models/fal-ai/stable-audio-3/small/sfx/text-to-audio/llms.txt
- ElevenLabs SFX v3 on fal: https://fal.ai/models/elevenlabs/sound-effects/v3/llms.txt
- Adobe Firefly audio [20 Aug 2026]: https://blog.adobe.com/en/publish/2026/08/20/adobe-firefly-expands-its-creative-ai-studio-generate-music-speech-and-sound-effects-in-one-place
- Licences of models we can't use:
  - AudioCraft weights: https://github.com/facebookresearch/audiocraft/blob/main/LICENSE_weights
  - MMAudio: https://github.com/hkchengrex/MMAudio
  - TangoFlux: https://huggingface.co/declare-lab/TangoFlux
  - AudioLDM2: https://huggingface.co/cvssp/audioldm2
  - Sony Woosh [18 May 2026]: https://ai.sony/blog/introducing-woosh-sony-ais-sound-effect-foundation-model

**Voice**

- ElevenLabs audio tags: https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4
- ElevenLabs pronunciation dictionaries: https://elevenlabs.io/docs/eleven-api/guides/how-to/text-to-speech/pronunciation-dictionaries
- ElevenLabs voice guide: https://elevenlabs.io/voice-guide
- ElevenLabs Voice Library addendum [6 Mar 2026]: https://elevenlabs.io/vla
- ElevenLabs Prohibited Use Policy [9 Oct 2026]: https://elevenlabs.io/use-policy
- ElevenLabs No-Go Voices: https://elevenlabs.io/docs/help-center/legal/what-are-no-go-voices
- OpenAI TTS guide, with deprecation notice [2026-10-01]: https://developers.openai.com/api/docs/guides/text-to-speech
- OpenAI service terms: https://openai.com/policies/service-terms/
- Hume TTS shutdown [notice 2 Oct 2026]: https://dev.hume.ai/docs/text-to-speech-tts/overview
- PlayHT and LMNT shutdowns [12 Nov 2026, a vendor-adjacent blog]: https://www.stork.ai/blog/playht-alternatives-2026
- Google TTS pricing: https://cloud.google.com/text-to-speech/pricing
- Gemini speech generation: https://ai.google.dev/gemini-api/docs/speech-generation
- Report that Chirp 3 HD custom pronunciation doesn't work: https://discuss.ai.google.dev/t/custom-pronunciations-not-working-with-chirp3-hd-voices/106259
- Azure SSML voice styles: https://learn.microsoft.com/azure/ai-services/speech-service/speech-synthesis-markup-voice
- Azure Neural HD voice updates [Mar 2026]: https://techcommunity.microsoft.com/t5/microsoft-foundry-blog/azure-speech-neural-hd-text-to-speech-recent-voice-updates/ba-p/4505380
- Amazon Polly newscaster style: https://docs.aws.amazon.com/polly/latest/dg/newscaster-tag.html
- Cartesia changelog: https://docs.cartesia.ai/changelog/2026
- kokoro-js: https://npmjs.com/package/kokoro-js
- Open-source TTS licences (a competitor's page; check each model's LICENSE): https://www.cartesia.ai/learn/open-source-tts
- EU AI Act Article 50 [Aug 2026]: https://www.orrick.com/en/Insights/2026/08/EU-AI-Act-Transparency-OBLIGATIONS-for-AI-Generated-Content-Article-50
- EU Code of Practice [16 Jul 2026]: https://www.dlapiper.com/en-us/insights/publications/2026/07/what-the-eus-new-code-of-practice-means

**Music**

- Suno terms [revised 10 Aug 2026]: https://suno.com/terms
- Suno and Warner deal [25 Nov 2025]: https://www.musicbusinessworldwide.com/warner-music-group-settles-with-suno-strikes-first-of-its-kind-deal-with-ai-song-generator/
- Udio downloads disabled [31 Oct 2025]: https://www.digitalmusicnews.com/2025/10/31/udio-downloads-disabled-umg-deal/
- Udio walled garden [17 Jul 2026]: https://www.digitalmusicnews.com/2026/07/17/udio-buydrm-deal-walled-garden/
- Eleven Music terms [9 Oct 2026]: https://elevenlabs.io/eleven-music-model-specific-terms
- Google Lyria 2: https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/lyria/lyria-002
- MusicGen model card: https://facebookresearch.github.io/audiocraft/model_cards/MUSICGEN_MODEL_CARD.html
- US Copyright Office AI report, Part 2 [29 Jan 2025]: https://copyright.gov/newsnet/2025/1060.html

**Organ**

- midi-js-soundfonts (FluidR3 CC-BY): https://github.com/gleitz/midi-js-soundfonts
- WebAudioFont: https://github.com/surikov/webaudiofont
- smplr: https://github.com/danigb/smplr
- Tone.js Sampler: https://tonejs.github.io/docs/15.1.22/classes/Sampler.html
- HamOrg tonewheel samples [21 Aug 2016]: https://bedroomproducersblog.com/2016/08/21/tonewheel-organ-sfz/
- VCSL: https://versilian-studios.com/vcsl/
- Tonewheel synthesis: https://oramics.github.io/synth-kit/literate/tonewheel.html
- Web Leslie emulation: https://github.com/mryangsj/web-leslie

**Libraries and public domain**

- Freesound FAQ: https://freesound.org/help/faq/
- Kenney Casino Audio: https://kenney.nl/assets/casino-audio
- Kenney Interface Sounds: https://kenney.nl/assets/interface-sounds
- Pixabay terms [20 Oct 2026]: https://pixabay.com/service/terms/
- Sonniss GDC bundles: https://sonniss.com/gameaudiogdc
- A Sound Effect EULA [17 Oct 2026]: https://www.asoundeffect.com/license-agreement
- Soundsnap licence: https://www.soundsnap.com/licence
- Artlist licence: https://help-center.artlist.io/privacy-terms/artlist-license/
- Splice terms: https://splice.com/terms
- Epidemic Sound after cancelling: https://help.epidemicsound.com/hc/en-us/articles/26254650213266-What-happens-when-a-subscription-is-canceled
- Pro Sound Effects and the BBC library: https://prosoundeffects.freshdesk.com/support/solutions/articles/48000859731
- BBC Sound Effects terms (via press coverage): https://www.techradar.com/news/the-bbc-is-letting-you-download-more-than-16000-free-sound-effect-samples
- "Take Me Out to the Ball Game": https://en.wikipedia.org/wiki/Take_Me_Out_to_the_Ball_Game and https://imslp.org/wiki/Take_Me_out_to_the_Ballgame_(Von_Tilzer,_Harry)
- "Charge!": https://en.wikipedia.org/wiki/Charge_(fanfare) (the article is flagged as needing citations)
- Pre-1923 recordings in the public domain [Dec 2021]: https://publicdomainreview.org/blog/2021/12/all-sound-recordings-prior-to-1923-will-enter-the-us-public-domain-in-2022

**Web audio and iOS**

- caniuse raw data: https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/opus.json
- AudioSession compatibility: https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/AudioSession.json
- MDN AudioSession.type [19 Aug 2026]: https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type
- WebKit bug 251532: https://bugs.webkit.org/show_bug.cgi?id=251532
- WebKit bug 264473: https://bugs.webkit.org/show_bug.cgi?id=264473
- Gapless playback: https://web.dev/articles/mse-seamless-playback
- Firefox bug 1628072: https://bugzilla.mozilla.org/show_bug.cgi?id=1628072
- ffmpeg-normalize: https://github.com/slhck/ffmpeg-normalize
- ffmpeg ticket #6071 (loudnorm on short clips): https://trac.ffmpeg.org/ticket/6071
- Wwise mastering levels: https://audiokinetic.com/en/mastering-a-game-with-wwise-part1
- Workbox cached audio and video: https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video
- Vercel cache-control headers: https://vercel.com/docs/caching/cache-control-headers
- MDN AudioBuffer [24 Jul 2024]: https://developer.mozilla.org/en-US/docs/Web/API/AudioBuffer
