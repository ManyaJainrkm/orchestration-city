# The gallery in the Conservatoire: design (draft for review)

Asked for by the owner on December 21: each project as a picture in a gallery, with the moving front pages of the ones that have a website. This page says what a visitor sees, where each picture comes from, and how to film them again.

## What a visitor sees

- Walking in at the Conservatoire's gates, or opening `#/conservatoire`, leads into an eight-sided room under a glass roof, with the sunset above it. The room has eight sides so that most pictures face the visitor at the door.
- **Every project has one picture:** the concert halls, the smaller repos and the forks.
- **A project with a live site** shows its front page, filmed, in a large gold frame. From across the room it is moving pixel art. Picking it brings the camera straight in front of it, and the same film plays sharp inside the frame, beside a panel with "Visit the live site".
- **A project with a poster of its own** shows that, in a tall frame, with "Read the full poster" in its panel. So far that is PITWALL (`agentic-ai`), the team's course poster.
- **The other projects** have a painted theatre poster with their real name. The scene on it (rooftops, a stage, the moon, a bridge, a cherry tree, a balloon) is decoration and says nothing about the project. The page says so.
- The panel gives the owner's summary or GitHub's description, the size or the languages, how much is the owner's, and links to the concert hall, Evidence Mode and GitHub. Previous and Next go round the room without walking.
- The bandstand keeps its own building. It still leads to its part of the list, and its forks also have posters here.

## Why films and not the live pages

Showing the real pages in the room would mean loading six websites at once. One of them sleeps and took about 24 seconds to wake when it was filmed, any of them could be down, and a browser does not let one page draw another as pixel art. A film is about 1 MB, always works, and the real site is one press away.

Films say the day they were made. If a project's address changes, its old film is not shown until it is filmed again.

## Filming

`pnpm record:sites` films every address under `live` in `config/city.config.json`, in about a minute. `pnpm record:sites venn` films only the projects whose name contains that word.

- It uses the Chrome installed on the computer with a new, empty profile, so nobody is signed in. No other tool is needed.
- `TOURS` in `scripts/record-sites.ts` says what the camera does on each page: wait, scroll, move the pointer, press a named button. It never types or sends anything.
- Each film is 8 to 10 seconds, silent, 960 by 600, and its end fades into its start so it repeats without a jump.
- The films hang in the order of `live`: the first is in the middle of the far wall.
- They are committed, in `apps/web/src/gallery/loops/`, about 5 MB in all. The daily deploy does not film, because it must not depend on six websites being up.

## Adding a project's own poster

1. Save it as a PNG, about 1200 pixels wide so its text can be read, as `apps/web/src/gallery/prints/<owner>__<name>.png`.
2. Add its size to `prints.json` beside it. A test checks that the two agree.

A project with a film keeps the film. PITWALL's picture is the finished one from the team's public repo, `poster/PITWALL_poster_24x36in_preview.png` at commit 127a76a. It names the team, the stakeholder and the professor, and credits the track map (CC BY-SA 4.0).

## Speed and comfort

- A film on the wall is copied to a small texture twelve times a second. Only films in view play: all of them on a computer, the nearest two on a phone.
- For a close look, the people and sofas step aside, so nobody stands in front of the picture.
- "Pause the films" stops them all. With `prefers-reduced-motion` they start paused.
- Every picture is also a button, so the gallery works from the keyboard, and the list view has everything without the 3D room.
