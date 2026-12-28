# Friends in the street

Three people stop for the visitor: Théo, who shows them round, Colette, who likes them, and Margot at the bandstand, who knows where the pictures hang. The picture is frame 8 of the storyboard, "Greet and interact with people". The code is in `apps/web/src/city/friends/`. The decisions are D64 and D66.

## 1. Who they are

|           | Théo                                                                          | Colette                                             | Margot                                                |
| --------- | ----------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| Looks     | Tweed flat cap, white sleeves, red waistcoat, a satchel                       | Red beret and scarf, long brown hair, navy pinafore | Dark hair, braces, a guitar case on her back          |
| Where     | On the quay, in the very first view                                           | At the railing of the bridge straight ahead         | At the gate of the bandstand, in cities that have one |
| Over them | A white bubble with a red exclamation mark, when he has something new to tell | A white bubble with a heart                         | A white bubble with a note                            |
| What for  | The Conservatoire first, or a walk to four places that have a story           | Company, and a nose she has seen before             | "That is not all of it": the way to the Conservatoire |

They are ordinary members of the cast, drawn in the same batch as everybody else. Until they have said their name, the page calls them "the boy in the flat cap", "the girl in the red beret" and "the girl with the guitar".

## 2. Talking

- Within 4 metres the page offers "Talk to ..." (E, or a tap). Answers are buttons, also on 1 to 3. No talk ever takes the controls away.
- **Whoever is new is called.** After a moment the nearest guide calls out one line ("Hey! First time in Manya's city?"), and E answers it from where the visitor stands. He calls while they walk, for seven seconds in all, and not again.
- **Nothing closes before it can be read.** What is said stays until the visitor answers it or closes it ("Close", or Esc). Walking away closes it, too, but only after as long as the line takes to read (2.5 seconds and one more for every 17 characters).
- The camera moves over the visitor's shoulder. Of all the places it could stand it takes the one that sees the most: no wall between, no branch across the picture, both people in it (`view.ts`). Any walking or dragging gives the usual view back.
- Every line is written by hand, at most 190 characters, and plain text. Tests check that every line can be reached and every answer leads somewhere.

### Whose city it is

`owner.ts` decides how the visitor is greeted. The site's own city is Manya's: he speaks of her and what she built, and the visitor is a guest. In any other city he asks once, "Are you the one who BUILT all this?". Whoever says yes is the mayor from then on, the richest builder in town; whoever says no is a guest of the account's name. It is a game: nothing is checked, and nothing opens for a mayor that is closed to a guest. Nobody guesses the owner's pronouns.

### The Conservatoire comes first

He asks what they would like to see. "The best part first." is the Conservatoire, whatever else there is; "The halls with a story." is his walk, with the Conservatoire at its end. Whoever walks into the bandstand meets Margot before the list of forks: she says that this is not all, and walks them to the Conservatoire, sends them there at once, takes them to Théo, or lets them read the list. The list itself says so, too, with links to the Conservatoire and back to the city.

### Something else every time

`gossip.ts` holds more than twenty small things he tells: his father's onion soup at the café, his friend Bastien who slips into the frosted building for the thrill, his school outside the city, how the bushes and the boats and the cars came to be as they are. He tells one when they meet again and one on the way, untold ones first, and only then the oldest again.

- **What is made up and what is not.** His own life is made up. What he says about the city really happened while it was built, and what he says about the visitor's city is only what it has. La Diva's appearances are never gossip: they come from the record.
- **On the way** he tells something after a few seconds. It stands at the top of the picture, so that he can be seen and followed, and stays until it is closed or asked about. Then he is quiet for nine seconds.

## 3. Théo's walk

**The stories are facts of the city's own data** (`stories.ts`). Nothing is told that is not there, and "How do you know?" says where it comes from.

| Story                                                        | Told when                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| One file holds the place up                                  | At least 5 other files, and 15% of all, call into it by resolved or inferred calls          |
| It rains on this hall                                        | Its tests fail now, since the date GitHub gives                                             |
| Many languages                                               | Three or more                                                                               |
| La Diva's statue                                             | There is a failed test run on record. He gives the number and leaves the date to the plaque |
| Functions nothing seems to call                              | Five or more are unreferenced. Never called dead or useless                                 |
| Nobody sleeps here                                           | At least 5 commits in the last 30 days                                                      |
| The big one                                                  | The most lines of code in the city                                                          |
| Private, gallery, forks, one way in, tests pass, a small one | When there is one                                                                           |

- **A walk** has up to four places, each another kind of story at another place, in the order of a short way from his corner.
- **The private hall** is classified, and he says no more: "CLASSIFIED. That is all I am allowed to say, and I think I just said too much." After that he plays hard to get. He can be pressed in nine ways, round and round for ever, has a different answer to each ("Careful. You are starting to sound interested."), and gives nothing away.
- **Told once.** Every story carries the commit it was read at. A repo with new commits is news again; otherwise the next walk goes to places not told yet.
- **The way** is found on a grid of 0.8 metres round every building, tree, lamp and table, and over the bridges (`paths.ts`, A*), then pulled straight.
- **Just in front.** Whoever leads, any of the three, goes about two metres in front of the visitor and a little to one side (three metres by bicycle), as fast as the visitor and never through them. An arrow over the way shows where to turn, and aims only at places that can be walked to in a straight line. When the visitor stops, so do they, and point; off the way, a new one is found from there.
- **The last metres** they go by themselves, so that it is seen where to stop. Cars go first. If the visitor travels far away at once, they come after them from behind. "Take me straight there" skips the walk.
- **At a hall** he stops on the far side of the gates, so the visitor ends up in front of them, and "I want to see inside" goes in. He is still there when they come out.

## 4. Colette

She is a student who should be writing her thesis. She is sweet, short and easy to walk away from, and that is all it ever is.

- **First meeting:** the leaf in the boy's hair, or the girl's bow.
- **The nose:** if the visitor comes back as the other one, or changes in front of her, she remembers the first: "Wait. I met a guy here, with a leaf in his hair. He had a nose just like yours. Do you know him?" The answers are "Yes, he is my brother.", "Or maybe you just like this nose." and "(Say nothing. Keep walking.)". Walking off counts as the last. It works both ways round.
- **It comes back:** the next time the visitor is the first one again, she has news for them, by what the other one answered. She asks about the nose once.
- **The fountain:** she walks there with them, just in front and at their speed.
- **La Diva's statue** stands on that way. From fourteen metres on she makes the visitor afraid of it: do not look her in the eyes, she comes when tests fail, the heels are heard first. Once that is read, her unpopular opinion: she admires La Diva, and has practised the walk at home. Each of the two lines waits to be closed or asked about, and is said once a walk; at the fountain the visitor can ask again. While La Diva is in the city, the statue lies in pieces and Colette says so. She tells what La Diva does, never when she was here: dates belong to the memorial.

## 5. La Diva

A friend runs from a footstep that falls within 17 metres, and from the stomp in the plaza, shouts "Run!", and is back three seconds after the last one near them. The rest of the street stays away until she has gone. The next talk begins with it. Nobody runs over water, and on a bridge people run along it.

## 6. What is remembered

In this browser only (`localStorage`, key `orchestration-city.friends`): whether Théo and the visitor have met, the ids of the stories and of the small things told, which accounts' cities they said are theirs or not, how often Colette has seen each of the two, and the three answers. No text, nothing sent anywhere. Junk in there is ignored. The developer's replay (`?replay`) neither reads nor writes it.

## 7. Less motion, no 3D

With reduced motion nobody walks: Théo is simply there, and so is the visitor's view. Without WebGL there is no street; the list view shows the facts of every repo there is.

## 8. What is checked

`apps/web/test/friends.test.ts`: every talk in every state; the numbers in the stories against the data they come from; no story without its fact; routes in cities of 3, 11 and 30 halls, step by step, never through a wall or water; whole walks with a visitor who knows only the arrow, on foot, running and by bicycle, and who stops, strays, travels away or walks off; that every line stays long enough to read; that he says something else every time; whose city it is; that nothing gets more out of Théo about the classified hall; the nose in all its cases; both of Colette's lines at the statue, once each, whole or in pieces; La Diva passing.

## 9. Later

More people with something to show, one at a time: a flower seller with gossip about commits, an old man with a cane who remembers past failures.
