# The city checklist

Everything the owner has asked for in the city and hall work, in priority order, one item at a time. Each item is ticked only after it is built, tested, checked against the references, and the owner has seen it. Nothing is dropped: items lower down are later, not optional.

Status: `[x]` done and reviewed by the owner, `[r]` built and checked, waiting for her review, `[~]` started, `[ ]` not started.

## 1. Repos as concert halls, spread through the city

- [x] 1.1 Repos are concert halls, not tall apartment blocks: a hall front with steps, columns, arched doors and a dome or vaulted roof.
- [x] 1.2 Halls spread through the city, not clustered round the square: on both banks, each in its own small square or on a bridge street.
- [x] 1.3 The repo's name at eye level, in the world: painted in pixel capitals on the marquee board over the doors, from the GitHub data. Close by, the floating label disappears and the board is the sign; further off, the label marks the hall; it always stays for the keyboard and screen readers.
- [x] 1.4 Walk in through the entrance gates: walking into the open gate enters the hall.
- [x] 1.5 Every hall reachable on foot (checked by a test that walks to each door).
- [x] 1.6 The weather over each hall still shows its CI health (stage lighting inside is 5.1).
- [x] 1.7 No two halls alike: stone, banner colour, curved or triangular pediment, paired or single columns, a dome on some bigger halls. Trees and lamps frame each front without blocking it.

## 2. Finding your way

- [x] 2.1 Prompts telling you which way each repo is: to your left, right, ahead, behind. A halls panel in the corner lists the nearest halls with an arrow, the way in words and the distance, and turns as you turn; "All halls" opens the full list. A test checks left and right against where each hall really appears on screen.
- [x] 2.2 Quick travel: click a prompt to go straight to that repo's entrance gates, without walking there. Each row has a Go button; the screen dips to dusk and you stand facing the gates.
- [x] 2.3 A side map: a small corner map that turns with you and shows nearby halls, the canal, bridges and square, with a pip on the border for every hall beyond its edge. Pointing at a hall in the panel lights it on the map.
- [x] 2.4 A full city plan (M, or the City plan button) listing every hall, numbered on a map and in a list with the way, the distance and its CI; click one to go to its gates.
- [x] 2.5 Paris-style finger posts at junctions pointing left, right and ahead to halls: green iron posts with navy enamel boards in cream pixel capitals, by the start, round the square and at both ends of each bridge. Between them every hall is signposted (tested).
- [r] 2.6 A short legend: what halls, the Conservatoire and the bandstand mean. In the city plan: halls, the Conservatoire (brick), the bandstand (green), classified, gates, you, canal and CI weather.

## 3. Every repo from the profile, each recognised

- [x] 3.1 Schema addition so non-analyzed repos carry their GitHub facts; shown to the owner line by line first. Approved as drafted (docs/all-repos-draft.md, D40).
- [r] 3.2 Concert halls for the strongest, analyzed work, by a written rule; config can promote or demote.
- [r] 3.3 The Conservatoire: one building with a room or window per smaller, earlier or course repo, with only what GitHub confirms (description, languages, CI, link). Inside, a gallery with a picture of every project (docs/gallery-design.md).
- [r] 3.4 The bandstand: forks where the owner has commits, as "contributed to X", listing only the owner's commits. Forks without her commits stay out.
- [r] 3.5 Private repos stay Classified plaques, with no name.

## 4. The visitor (the player's own character)

- [x] 4.1 A preview sheet of the character and its poses, approved before the full build.
- [r] 4.2 Look: cute, slightly oversized head; dark brown ponytail; a red bow; a navy short coat with a visible hem; a tan backpack with straps and buckles; a plum skirt; boots. Built as a real 3D figure (characters.ts, cast.ts), pixel-shaded by the city's palette pass.
- [r] 4.3 Always seen from behind or side-behind; the camera never shows the face.
- [~] 4.4 Controls: WASD and arrows, relative to the camera, diagonals normalised, Shift to sprint, smooth turns (no tank controls, no instant turns). Walking backwards keeps the rear view. Run 5.2 m/s and sprint 8.4 m/s with eased acceleration are built and measured; camera-relative diagonals not yet.
- [~] 4.5 Mouse: drag to look left, right, up and down, orbiting behind and never round the front. On a phone, a drag low on the screen walks.
- [r] 4.6 Default movement is a lively anime-style run: alternating legs, opposed arm swing, slight forward lean, gentle bounce, small torso turns.
- [r] 4.7 Secondary motion: ponytail swings and lags, bow follows, backpack bounces unevenly and settles late, coat hem moves.
- [r] 4.8 Deliberate imperfection: uneven arm swing and strides, a higher shoulder now and then, head tilt, small balance corrections; never constant jitter.
- [r] 4.9 Natural stopping: finish the step, slow down, arms settle at different times, backpack and ponytail settle, a small weight shift.
- [ ] 4.10 Natural turning: head first, shoulders follow, lean into the turn, a small corrective step sometimes.
- [r] 4.11 Idles at natural intervals: breathing, weight shifts, looking round, looking up, adjusting the backpack strap, touching her hair, stretching.
- [~] 4.12 Contextual idles: turn toward a cafe, look at the fountain's water, look up at a hall, turn toward a street musician, acknowledge a passer-by. Looking up near a hall is built; the others not yet.
- [~] 4.13 Small vulnerable moments: hesitating and looking left and right before a crossing, slowing near unfamiliar places, a wobble stepping off a kerb, moving aside for a cyclist, pausing for a musician. The kerb wobble is built; the others not yet.
- [ ] 4.14 Eight directions of movement with proper rear and side-rear poses.
- [~] 4.15 Camera: trails slightly above and behind, gentle lag, visitor in the lower middle, no shake, comes closer when a wall is in the way.
- [r] 4.16 Cannot walk through buildings, trunks, lamp posts or the water; crosses bridges.
- [r] 4.17 Greeting people: three of them wave, show a speech bubble and can be talked to, and a line stays until it is read (docs/friends.md). A dog to pet is still to come. Never all at once, never blocking movement.
- [ ] 4.18 Preview sequence of the 15 moments in the spec (idle, runs in each direction, stop, turn, secondary motion, balance correction, strap, look up, hesitate at a road, greet, run through a garden).

## 5. Inside a hall

- [ ] 5.1 On entering: the repo name above the stage, a short description beneath, musicians in sections for its real modules, the conductor playing its composition, stage lighting for its health, a small plaque of its main technologies.
- [ ] 5.2 Layout: name, summary, tech stack and CI at the top; Architecture Gallery (dependencies, system design) on one side; Project Programme (releases, activity) on the other; the orchestra in the middle; audience seating in front.
- [ ] 5.3 Selecting a section opens a dossier as a floating retro-game panel: what it does, the evidence (its real folders and files), CI, links to source, dependencies, recent changes and GitHub.
- [ ] 5.4 Two modes: Exploration (music, architecture, characters; detail appears progressively) and Evidence (source files, architecture, technologies, CI, demos, GitHub activity), reachable without breaking the atmosphere.
- [ ] 5.5 Only what the repo substantiates: sections named from real module structure; no invented "Backend" or "Frontend" labels.
- [ ] 5.6 Looks like an opera house, behaves like an interactive codebase visualization, has the depth of a developer portfolio. Dashboards support it; they are not the main attraction.
- [ ] 5.7 Walk out of the hall and back into the city, outside its gates.
- [r] 5.8 The project's own front page hangs behind the orchestra, where there is one (D67).

## 6. The street and its people

- [r] 6.1 People as real 3D figures (head, body, arms, legs, clothes, props on a posed skeleton), never sprites or camera-facing cards: 12 distinct walkers and 14 people in scenes, each with its own look.
- [r] 6.2 Dog walkers with a 3D dog on a lead, and cyclists on 3D bicycles by the kerb.
- [~] 6.3 Rounded vintage cars: a 2CV-style car and a sedan (done); the "Livraisons" delivery van (not started).
- [r] 6.4 Trees taller than people: real 3D trunks and branches through layered leaf clusters, cherries and plane trees in three shapes each, readable from every side.
- [r] 6.5 Cafe fronts as in the references: Cafe de l Orchestre with its painted sign, striped awning, lit windows with people inside, round tables, checked and rattan chairs, a chalkboard menu, wall lanterns, planters and pots, people sitting out.
- [~] 6.6 Street corners: traffic lights with a lit walk figure, bollards, a Guimard metro entrance, street name signs. The metro entrance and the bollards at the crossings are built (9.8); traffic lights and street name signs not yet.
- [ ] 6.7 Deliberate imperfection on everything: small leans and turns on lamps, benches and chairs; varied awnings.
- [ ] 6.8 A wider, more open first view, showing more roads, the square, the dome and halls.
- [r] 6.9 The far bank behind the quay feels like city too, not open ground. The background grid now reaches the edge of the walkable city, so blocks with shops and lane life stand behind the quay row (9.11).
- [ ] 6.10 Romantic Paris at scale: more roads visible, more city features, a city that feels specific.

## 7. Environment art upgrade (owner's art direction, Dec 19)

Keep the eye-level, third-person view, the controls, collision, layout and GitHub data exactly as they are; improve the world around the camera. Real geometry and materials, never photos or image planes. Better artwork, not more pixelation or global dithering.

- [ ] 7.1 Ground as designed street zones, no large featureless brown or grey areas: pavement, roadway, opposite pavement, thresholds, kerbs and corners, planted areas, each its own material.
- [ ] 7.2 Cobbles: individual irregular stones, varied tone, dark joints, size with perspective, a few cracks, drains and covers, worn edges, wet patches with reflections, scattered leaves and petals; no repeated square tiles.
- [ ] 7.3 Roads: darker surface, kerbs, crossings, subtle markings, drains, bollards, room for cars and carriages.
- [ ] 7.4 Haussmann facades: cornices, framed windows, sills, pilasters, recessed entrances, keystones, wrought-iron balconies, French doors, flower boxes, shutters, shopfronts, mouldings.
- [ ] 7.5 Roofs: slate mansards, dormers, several chimneys, ridges, ornaments, skylights, varied tones; not one roof repeated.
- [ ] 7.6 Windows with character: dark, warm-lit, curtained, furniture silhouettes, flower boxes, open shutters; restrained glow that never hides the architecture.
- [ ] 7.7 Building variety: heights, widths, floors, facade colours, balconies, rooftops, shopfronts, entrances.
- [~] 7.8 Shops with identity: cafes, a bakery, a bookshop, boutiques, a florist, a music shop, restaurants; readable signs, lettered windows, warm interiors, display shelves. Cafes, bakeries and patisseries, florists, bookshops, boutiques and bistros are built, each with its own name, window display and warm interior (9.12); a music shop not yet.
- [r] 7.9 Cafes: striped awnings, signage, big windows, round tables, patterned chairs, pots, chalkboards, lanterns, pastries; a few seated people.
- [~] 7.10 Trees: trunks and branches through the canopy, irregular layered clusters, several shades with sunset highlights and olive shadows; cherries in pinks and cream with fallen petals; no two alike.
- [ ] 7.11 Planting: flower beds, shrubs, window boxes, climbing vines, pots, hedges, riverside plants.
- [~] 7.12 Street furniture placed by street geometry: ornate lamps, benches, bins, bollards, street signs, metro signs, bike stands, market, newspaper and flower stalls, bus stops, stone planters, small fountains, railings, notice boards; walking room kept. Built: lamps, benches, bins, bollards, the metro entrance, bike stands, market stalls, flower barrows and planters, placed by rule along every lane and kept clear of the walking routes (9.8, 9.13, 9.14). Not yet: street name signs, newspaper stalls, bus stops, small fountains, notice boards.
- [r] 7.13 People: couples talking, cafe sitters, a dog walker, a cyclist, street musicians, window shoppers; idle and walk cycles; no identical repeats; not crowded.
- [ ] 7.14 Vehicles: rounded French cars, delivery vans, a horse-drawn carriage, bicycles, street carts; headlights, wheels, smooth motion on the road, stopping for crossings.
- [r] 7.15 Sky: layered sunset, pink and mauve, peach and orange low down, purple cloud shadows, thin bands, gentle dithering, not flat or dotty.
- [ ] 7.16 Light: one sunset sun, warm gold on facades, cool purple shadows, long soft shadows on the pavement, shop light spilling out, lamps with gentle halos and light on the ground, no white blobs.
- [r] 7.17 Depth: near things sharper and higher contrast, distant buildings softer and simpler; the city continues beyond the street.
- [ ] 7.18 Water: moving ripples, reflections of lamps, buildings and sunset, moving highlights, floating petals, animated fountain.
- [ ] 7.19 Composition in layers: foreground props, midground cafes, trees, lamps, roads and halls, background rooftops, domes and skyline; branches, balconies or lamps framing the top of the view.
- [ ] 7.20 One pixel-art treatment for every asset: grid, texture resolution, outlines, palette, shading, dithering.
- [ ] 7.21 Ambient life, never in sync: windows, trees, petals, lamps, people, dogs, bicycle wheels, cars, cafe sitters, water, fountain.
- [ ] 7.22 Stays responsive on an ordinary laptop: instancing and level of detail for repeated things.
- [ ] 7.23 QA from the player camera, compared with the references: ahead along a street, slightly left, slightly right, up at the buildings, down at the pavement, near a cafe, beside a tree, at a crossing, near a repo entrance, toward the skyline.

## 8. Checks for every item

- [ ] 8.1 Tests pass, lint and types clean, naming scan clean, no dashes in copy.
- [ ] 8.2 Frame time checked on a laptop and on the owner's phone (which phone model?).
- [ ] 8.3 Screenshots beside the matching reference for the owner's review.
- [ ] 8.4 Commit and deploy only with the owner's OK.

## Open questions

- Hall music decisions A and B (docs/hall-design.md).
- Whether the portrait-gallery mood image is the owner's own.

## 9. Active now: the visitor, the people and the street scenes (owner's directives, Dec 19)

Moved out of "after launch" into active scope by the owner. Everything here is real 3D geometry; the pixel look comes from the palette pass, flat shading and outlines, never from sprites or billboards.

- [r] 9.1 The visitor as a 3D figure seen from behind, with run, stop, turn-on-the-spot steps, idle variations, asymmetry and secondary motion on ponytail, bow and backpack.
- [r] 9.2 At least eight distinct people: a girl in a red beret and navy coat, a gentleman in a brown trench coat and scarf, a woman with a long ponytail carrying flowers, an elderly man in a flat cap, a musician with a case, a cyclist, a dog walker, a couple walking hand in hand; and more.
- [r] 9.3 What they do: walk, stand, talk, nod, sit, sip, read, play the accordion, wave, wait at a crossing, browse a window, walk a dog, cycle.
- [r] 9.4 On the quay facing the first view: a bookshop, a bakery with its baker and a window shopper, the cafe with people at its tables, a florist with buckets of flowers and the florist.
- [r] 9.5 On the promenade: people on benches, an accordionist with an open case, two people talking, someone waiting at each crossing.
- [r] 9.6 Movement: run 5.2 m/s, sprint 8.4 m/s with Shift, eased start and stop, the run cycle tied to the distance covered; collision with the new tables, planters, stands and people.
- [r] 9.7 Sky and distance: banded sunset with a sun, halo and layered clouds; near things sharp, the middle distance muted, far things hazy and warm.
- [r] 9.8 A Metro entrance in the Art Nouveau manner (iron balustrade, stems with amber lamps, the lettered sign, steps going down), bike parking with two parked bicycles, a bin by each bench, bollards at the crossings.
- [r] 9.9 Irregular setts with rounded tops, odd stones and damp patches; drains in both gutters and manholes in the lanes; window states on every background block (curtains, a lamp or plant against the light, shutters open, closed or half closed, in one colour per building).
- [r] 9.10 Quieter labels: smaller type, slightly translucent, and only the two nearest show at once (all stay in the page for the keyboard and screen readers).
- [r] 9.11 The whole map populated, not just the first view: the background grid now reaches the edge of the walkable city (radius 130) in every direction, so no view ends in open ground; the audit (people within 20 m of every 6 m cell) went from 925 empty cells of 1,319 to 5, all inside the concert hall.
- [r] 9.12 Shop prefabs in six kinds with names from a list (cafe, bakery or patisserie, florist, bookshop, boutique with dress forms and hats, bistro with candlelit tables), each with its sign, lit windows, awning, people outside and a waiter at the cafes and bistros; a compact version for narrow lanes.
- [r] 9.13 Every background block has a ground-floor use from a fixed cycle keyed by its grid place (shops, or a home with a bench, a bicycle and flower pots), and its lane a scene: a busker with listeners, neighbours talking, a flower barrow, a market stall, a dog walker stopped to chat, or a bike rack and someone waiting. Side streets are cobbled lanes, and walkers, couples, a parent with a child, cyclists and dog walkers use them end to end.
- [r] 9.14 The square: sitters and couples on its benches, a musician by a lamp with two listeners, people talking at the fountain and a child watching the water, four cherries, two cafe pavilions with terraces and waiters, and a market of four stalls (fruit, flowers, cheese, bread) with vendors and customers; walkers across it and round it.
- [r] 9.15 The boulevard, the bridge streets and every hall's forecourt: flower barrows, buskers, people talking, cyclists, a stall and a cafe table, sitters on the forecourt benches and people looking up at the halls.
- [r] 9.16 About 830 animated people at 60 fps: people behind the camera or past 95 m are not drawn, those near are posed every frame, the middle distance every second frame and the far every fourth.
- [r] 9.17 Ten-view check in the running game from the start and the square, with collision and hall navigation retested (screenshots in references/progress/populated).
- [r] 9.18 Greeting interactions: a guide with a walk through the city's own facts, somebody on the bridge, and one at the bandstand who shows the way to the Conservatoire (D64, D66). [ ] A dog to pet.
- [r] 9.19 Seasons by the real calendar: light snow in winter, melting away by the middle of March, and a shower now and then in spring (D69, docs/seasons.md).
