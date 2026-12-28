# The concert hall and its music: design (draft for review)

Target: `references/hall-interior-strings.webp` (local only). This page says what exists, what the hall should be on December 24, three decisions it needs from you, and the order of the work. It follows PLAN 4.8, 4.10 and Days 8 to 9.

## 1. What exists today

- The compiler turns each repo into a score (D26 to D29), and the daily deploy publishes one score per repo: `data/<generation>/scores/<owner>__<name>.json`. The longest note in today's scores is one bar (2 seconds).
- `packages/player` turns a score into sample triggers (D30). A local development page plays them with Web Audio, and `scripts/render.ts` mixes the same triggers into the listening clips.
- The string samples (VSCO 2 Community Edition, CC0, D7) live only on this laptop, in `.cache/samples`. The five instruments the scores use need 149 files, 234 MB of WAV, each about 11 seconds long.
- The site plays no sound. On the plaza, the hall is a facade, and the page says it "opens soon".

## 2. The hall for December 24

- **Getting in.** The walk to the hall (D38) ends at its doors, and a link in the list view also opens `#/hall`. It is a lazy chunk like the plaza, so the 3 second list view never loads it. The first click on the door also unlocks audio, as browsers require. The music starts muffled behind the door and clears over about 1.5 seconds, as PLAN 5 says.
- **The room,** after the reference: a proscenium stage with red curtains, a tall arched window behind the stage showing the sunset skyline, a chandelier, side balconies. It uses the same pixel pass, palette and batching as the plaza and a fixed camera in the aisle.
- **The backdrop** (D67). Behind the orchestra hangs the project's own front page in a gold frame, from cords, over the middle window; the side windows keep the sunset. It is the picture the Conservatoire has (docs/site-data.md): a short film of the live site, a poster, or in other people's cities what the search finds. A film moves only while the music plays, and never with reduced motion. A dark page is lit up, or its text would be lost from the seats. The programme says where the picture is from. A repo without a picture keeps the whole window.
- **The orchestra.** One section per repo, seated in an arc. Each section shows at most a few players, and the rest of its files share a back desk (PLAN 4.10). The repos play in config order with a bar of rest between them (score rules section 10). The section that is playing has its players bow on their own notes. The others sit still.
- **What is playing,** in the DOM at full resolution: the repo, its CI state, and the phrase playing now, which links to that function in Evidence Mode. Every sound traces back to code (M3).
- **Controls:** play and pause, previous and next section, volume and mute. They are reachable by keyboard. With `prefers-reduced-motion`, the stage stays still and the music is unchanged.
- **CI is seen, not heard** (D58). The music is the same whether the tests pass or fail. The weather over the hall and La Diva show a failure.

### What a visitor sees on entering (owner, Dec 19)

The first view inside a repo's hall, in the style of the hall storyboards (`references/street/`, local only):

- The repository name above the stage.
- A short description beneath it.
- Musicians seated in sections, one section per major code module.
- The conductor performing the composition generated from the repo.
- Stage lighting that quietly shows the repo's health: warm and steady when CI passes, dimmer and cooler when it fails or is stale.
- A small plaque with its primary technologies.

The visitor's own character stands in the foreground, seen from behind, as in the storyboards.

### Layout and the two ways in (owner, Dec 19)

The hall's floor plan, front to back: the repository name with its summary, tech stack and CI status above the stage; an Architecture Gallery (dependencies and system design) on one side and a Project Programme (releases and repository activity) on the other; the orchestra as the main performance in the middle, conductor and musicians by section; audience seating where the visitor moves closer, selects a section, listens and inspects.

Two information experiences, and the second never breaks the atmosphere of the first:

- **Exploration.** Music, architecture, musicians, characters and the city. Technical detail appears progressively.
- **Evidence.** A recruiter or engineer deliberately inspects source files, architecture, technologies, CI results, demos and GitHub activity. This is the existing Evidence Mode, reached from inside the hall.

Selecting a section (clicking its musicians) opens a dossier as a floating retro-game panel beside it, not a wall to walk to: what the section does, the repository evidence behind it (its real folders and files), its CI state, and links to the source, dependencies, recent changes and GitHub.

**Rule: only what the repository substantiates.** Sections are named from the repo's real module structure (its top-level folders and packages, as the analyzer reads them). If static analysis cannot reliably say what a module does, the panel shows its real name and contents and says so; it never invents a neat "Backend" or "Frontend" label to fill the stage. Every line in a dossier links to the evidence it came from.

The hall should look like an opera house, behave like an interactive codebase visualization, and give the depth of a developer portfolio. Dashboards support it; they are not the main attraction.

Two of the mood images for this (an isometric theatre plaque and a pixel opera with a packed audience) look like screenshots from other people's games. They are used for mood only, never traced or copied.

## 3. Three decisions for you

**Approved by the owner on December 19: A, B and C, each as recommended (D42, D43).**

**A. Where the site's samples come from.** The site needs a small, compressed copy of the 149 samples. Notes last at most 2 seconds plus a release of up to 1 second, so each sample is cut to 3.5 seconds with a short fade, then encoded as AAC (`.m4a`), which every browser can decode. That is about 8 MB in all, loaded per section as needed.

- **Recommended:** encode them once on this laptop with a small script (it needs `ffmpeg`, which is not installed here; installing it is your call), and commit them with a list of checksums and the upstream commit they came from. The daily deploy then needs no 234 MB download, and the site plays the same bytes every day. These are third-party CC0 recordings, not pipeline output, so the "never commit generated data" rule is not about them. Still, it is your repo, so it is your call.
- **Alternative:** the deploy workflow downloads the 149 files from the pinned upstream commit, checks them against the checksums, and encodes them each run. The repository stays text only, but every deploy downloads 234 MB, and the runner's `ffmpeg` version can change the bytes from one day to the next.

**B. No Tone.js.** PLAN 4.8 and D30 planned Tone.js for its shared transport. The trigger plan already schedules Web Audio directly, and the audio clock (`AudioContext.currentTime`) can be that transport. Each frame, the stage reads the clock, subtracts the output latency, and finds the notes sounding. That keeps the PLAN 4.8 principle (visuals pull from the clock, so a dropped frame never desynchronizes) without a dependency, and keeps the hall chunk smaller. Recorded as D43. The cost is writing about 100 lines of scheduling: a lookahead window, pause, and a low-pass filter for the door.

**C. What gets cut if time runs short.** The PLAN 5 cut order is plaza weather, then hall animation polish. For the hall, I propose this order: cut the balconies and chandelier first, then bowing animation (players sit still and only light up when they play). Never cut: the music, the controls, the Evidence links and the sync gate.

## 4. Order of work

**Changed by the owner on December 21: step 2, the room, was built first** (D45), one hall for each repo at `#/hall/<owner>/<name>`, entered through its gates in the city. As built:

- A section is a folder that holds functions, whoever wrote them, or a file when all the code is in one folder (D46). At most five sections: folders the owner wrote in are named first, then the largest, and the rest share one called "Other". The largest section seats one musician for every three functions, from 3 to 6; the others fewer in proportion, at least 3. The largest sits at the left.
- When teammates wrote part of a repo, the sections with the owner's code have gold names.
- Selecting a section brings the camera to its players. The panel says how many of its functions are the owner's and lists those, each linked to its lines on GitHub. Its other files are linked with a count, and their functions are not named.
- The programme has the summary, CI, code size, links to Evidence and GitHub, and "Visit the live site" when the project has one.
- The light is warm, and dimmer and cooler when CI is failing or not known.
- The players hold a ready pose. They do not pretend to play before there is sound, and the page says the music is still to come.
- Every section plays strings, because today's scores are written for strings only. Brass or woodwind sections need a new score version, which the owner reviews.
- Not built yet: sound, the Architecture Gallery, recent commits, and the plaque of technologies.

Each step ends with something for you to hear or see, and your review, before the next one starts.

1. **Sound on the site.** The samples (decision A), an audio engine in `apps/web` (clock, scheduling from the trigger plan, samples loaded per section, door sweep, volume and mute), and a plain `#/hall` page with the controls and the now-playing panel, with no 3D yet. Afterwards, the music plays on the live site and you listen on your laptop and your phone.
2. **The room.** Stage, curtains, window, the sections' seats and players, camera, all in the plaza's pixel pass.
3. **Playing together.** Players bow on their notes, read from the clock; the sync offset is measured (PLAN 4.8 gate); the door on the plaza; keyboard and reduced motion checked.
4. **Device gate** (PLAN 6.5): load time, frame rate and memory on the laptop and your phone, with the plaza and the hall.

## 5. Time

Plainly: steps 1 to 3 are about three days, and today is December 19. These Dec 24 gates are also still open: your blind listening test, the matching benchmark, the load gate, Playwright with axe, and the README. Step 1 matters most, because it also lets you take the listening test in a browser. If the days run short, the room gets simpler (decision C) before any gate is dropped.
