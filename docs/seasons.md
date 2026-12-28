# The seasons

The city keeps the real calendar (D69). It is always the same golden hour, but in winter a light snow lies on it, and in spring a shower passes now and then. The code is `apps/web/src/city/season.ts` (the calendar), `snow.ts` (what lies) and `Falling.tsx` (what falls).

## 1. The year

| When                     | What                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| November 20 to January 5 | Snow gathers from nothing to as much as there ever is, which is still light: the paths stay clear      |
| January 5 to February 10 | It lies. In about half of the quarter hours it snows for eight minutes                                 |
| February 10 to March 13  | It thins out, day by day, and is gone. In March no new snow falls                                      |
| March 13 to May 31       | In about one of three turns of twenty minutes a shower passes, for seven minutes. The rest is sunshine |
| June 1 to November 19    | Nothing                                                                                                |

- **The day is the visitor's own,** by their computer's clock. The months are those of Paris, also for a visitor in the southern half of the world: it is this city's winter, not theirs.
- **The same for everybody.** Whether it rains at a moment is worked out from that moment, not thrown like dice, so two people looking at the city together see the same shower. Nothing is asked of a weather service, and nothing is claimed about the real weather anywhere.
- **To look at another season** add `?season=winter`, `thaw`, `spring` or `summer` to the address.

## 2. Not to be confused with a failing build

Weather over ONE hall is its tests: a dark cloud raining on that roof means they fail. The season is over the whole city, thin and bright, with the sun out, and the line under the city says that it comes from the calendar. La Diva's storm is sour green and pushes any shower aside.

## 3. How it is drawn

- **Snow** is part of the materials of everything that stands still. It lies where a surface looks up: thick on ledges, awnings, boughs and hedges, in patches on the paving, thin on the roads. People and cars move, so they carry none. Nothing is added to the scene, so it costs no draw calls.
- **Its colour:** the sunset would turn white to salmon, so snow has a little blue of its own: white where it lies thick, lilac at its edges.
- **Flakes and drops** are points and lines placed by their shader in a box that goes along with the camera: 900 flakes, or 1,000 drops and 160 splashes. The stones darken a little while it rains.
- **Sound:** a shower is heard, much more softly than La Diva's storm, and the birds go on singing.
- **Indoors** there is no season: the halls share the city's materials, with the snow at zero.
- **Reduced motion:** snow lies, nothing falls.

## 4. What is checked

`apps/web/test/season.test.ts`: snow on given days, no jump from one day to the next over three years, how often it rains and snows, that showers come only in spring and swell and fade, and that snow keeps what a material already draws.
