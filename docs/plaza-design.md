# Plaza design (draft, Dec 17; for Manya's review)

**Update, Dec 19 (D38).** Steps 1 to 3 are live. The camera section below is replaced: the default view is now at eye height, 1.7 m, on the promenade of the near quay (stroll storyboard frame 2), and steps 4 and 5 (nature and street detail) move into the walk to the hall (PLAN 5, "Revised December 19"). The rest of this page still holds.

**Update, Dec 19, later (D38).** Built for the eye-level view, after the owner's review ("the tree looks shorter than the user"; "more roads"; "make the city more specific"):

- Trees taller than the lamps: plane trees about 12 m with a bare trunk and a high crown, cherries about 7 m with a wide pink umbrella. Each crown is about two dozen small leaf clumps, shaded smooth with a leaf speckle, so it reads as foliage, not facets.
- Streets: the near quay gets a promenade, a road with a dashed centre line and kerbs, and a pavement; a ring road runs round the square; the boulevard is a road between pavements; side streets run round every background block and away from each bridge, with zebra crossings.
- A row of cafe buildings on the near quay, terraces out on the pavement.
- Paris street furniture in its dark green: advertising columns, kiosks, booksellers' boxes on the quay wall; benches facing the water and the fountain; lanterns on fluted posts; arched stone bridges with balustrades; a barge moored by the far quay.
- People walking and cars driving, placed by their shader on straight routes (two draw calls).
- Cobblestones underfoot, fading out with distance.
- Signs of buildings that another building covers are hidden from view but stay in the page for the keyboard.

Targets: `references/city-plaza-sunset.webp`, `references/city-plaza-dusk-canal.webp`, and the stroll storyboard (local only). This page says what the plaza gets wrong today, what it should become, and the order of the work. It extends PLAN 4.10 and the Days 8 to 9 vibrance line; it changes no rule.

## 1. What the references do that the plaza does not

Compared at the same 270-pixel height. Snapping the references themselves to 270 pixels still leaves them beautiful, so the low resolution is not the problem. The gaps are composition, colour, light and detail.

|           | References                                                                                                                                                                                                               | Plaza today                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Camera    | Three-quarter aerial view from one corner. The square fills the centre, the hall sits upper right, and the canal sweeps diagonally across the lower right. Foreground roofs are cut off by the frame, which gives depth. | Head-on and symmetric. Buildings form a curved wall that hides the square. The fountain is a few pixels. |
| Buildings | Few, large, all different: cream limestone, iron balconies with flower boxes, blue-grey mansard roofs, dormers, chimney pots, arched shop fronts with awnings.                                                           | Many small identical towers. Flat peach walls, purple caps, one-pixel windows.                           |
| Hall      | The focal point. Golden, lit from inside, a ribbed dome, statues, banners, steps with a red carpet.                                                                                                                      | A beige block whose dome is mostly hidden behind the ring.                                               |
| Ground    | Even slabs of pale stone, in rings round the fountain, flower beds, a ring path round the fountain, benches.                                                                                                             | One flat pink plane.                                                                                     |
| Nature    | Trees everywhere (two greens and a highlight), pink blossom trees, ivy, flower boxes.                                                                                                                                    | A handful of green balls. No blossom.                                                                    |
| Water     | A canal that curves, quays with railings, one or two arched bridges, gold reflections of the lamps.                                                                                                                      | A flat blue strip across the bottom.                                                                     |
| Light     | Every window warm, lamps with halos, light pooling on the paving.                                                                                                                                                        | Windows as dots, lamps that do not glow (no bloom yet).                                                  |
| Sky       | Pink to orange to violet, bands of small clouds, a low sun, three layers of skyline fading into haze.                                                                                                                    | A purple gradient and one flat cut-out skyline.                                                          |
| Signs     | One sign per building, spread across the scene.                                                                                                                                                                          | Nine labels piled in the middle.                                                                         |
| Colour    | Warm cream, gold and crimson against cool slate and violet.                                                                                                                                                              | 21 colours picked by eye. No real greens, little gold.                                                   |

## 2. The design

**Time of day.** The stroll storyboard's evening: a pink, orange and violet sunset sky with every lamp and window already lit. It keeps the sunset's colour and the dusk's glow, and stroll mode is drawn in it.

**Camera.** A three-quarter view like the references: raised about 35 degrees, turned about 30 degrees off the boulevard. The hall is upper right, the canal lower right, and repo buildings fill the left and centre. The same layout must also work at street level later, for stroll mode (PLAN 11), so streets are real streets with fronts facing them, not a stage set.

**Layout.**

- The fountain square is the centre. It has a round fountain on a stepped base with a conductor statue on top: a statue with a raised baton, tying the square to the music. Round it run a ring path, four flower beds and benches.
- A tree-lined boulevard runs diagonally from the square to the hall steps, with lamps and banners on both sides.
- The canal curves along the right and front, with a quay, an iron railing and two arched stone bridges, one of them on the path a visitor takes from the edge of the scene into the square.
- Repo buildings stand round the square and along the boulevard, each facing a street. Each has its own awning, and its DOM sign sits on the awning, so the signs spread out with the buildings instead of piling up.
- Unlabelled background blocks fill the streets behind. They are larger and fewer than today and share the same kit.

**Building kit** (one kit, varied by seed so no two look alike):

- Ground floor: an arched shop front with a striped awning, a door and cafe tables on some buildings.
- Upper storeys: tall windows, some lit gold and some dim; iron balconies on two floors; flower boxes.
- Roof: a blue-grey mansard with dormers, and chimney stacks with orange pots.
- A corner rotunda on one or two buildings.
- The classified building keeps its frosted windows.

**The concert hall.** It is the brightest thing in the scene. It has a ribbed dome with gold ribs and a lantern, a central pavilion with three tall arched windows lit from inside, columns, statues on the roofline, treble-clef banners, wide steps and the red carpet. It is inspired by Paris opera houses, not a replica.

**Colour.** 98 colours (D44): 56 sampled from the two plaza references and the stroll storyboard by k-means clustering, plus 8 accents added by hand (two greens, a leaf highlight, blossom pink, lamp light, sun, and two waters), because small areas are lost in sampling. A side-by-side page, `references/plaza-palette.html` (local only, like the references), shows both references snapped to today's 21 colours and to these 64. The proposed palette replaces `PALETTE`; the pixel pass already reads it. The other 34 come from the sunset reference (its sky and skyline) and from two ramps of close shades, for paving and for water at sunset.

**Light.** Bloom on windows, lamps and the hall, run at the low internal resolution before the palette snap (PLAN 4.10 step 3). Warm pools of light under lamps. On the canal, lamp reflections as broken vertical streaks.

**Sky.** A gradient from pink near the horizon through orange to violet, with dithered cloud bands and a low sun behind the skyline. The skyline has three layers: near rooftops, a middle band of domes and spires, and a far hazy band.

**Kept from today.** The pixel pass, the internal height of 270 pixels, instanced batching with a draw-call budget, DOM signs, CI weather over each roof, and the pure, tested layouts (`plazaLayout`, `fillerLayout`). All of these are foundations, and the redesign builds on them.

**Not now.** People, cafe diners, buskers, boats and market stalls (PLAN 4.10 keeps them off December 24), and real landmarks such as an Eiffel Tower (still open, PLAN 8).

## 3. Order of work

Each step ends with a screenshot next to the reference for your review before the next one starts.

1. **Composition.** New camera and layout in plain grey shapes: square, boulevard, curved canal and bridges, building plots, sign placement. This is where most of the change in feel comes from. Layout tests updated.
2. **Colour, sky and light.** The palette, the new sky, bloom, and window and lamp glow.
3. **Building kit and hall.** Facades, balconies, roofs, chimneys and awnings; the hall's dome, windows, statues and banners.
4. **Nature and water.** Trees, blossom, flower beds and boxes, ivy, canal reflections.
5. **Street detail.** Cafe tables and umbrellas, benches, banners on lamp posts, paving patterns.

Each step checks the frame budget on a laptop, and the phone check (PLAN 6.5) runs after step 3.

## 4. Time

Plainly: steps 1 to 3 are about two to three days of work, and steps 4 and 5 about one to two more. The Dec 24 gates also need music in the hall, which is not built yet. If the plaza goes first, the hall and its music will be tight for Dec 24. The safe order is plaza steps 1 to 3, then the hall and its music, then plaza steps 4 and 5.
