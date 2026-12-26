# Grounding

For each word: what a player can see or hear that pins it down before the game first needs it. "Needs" means a beat which cannot be passed
without choosing it (or a word like it). Only things every player meets are counted; what a player learns from free talk or from a miss is extra.
`test/game.test.js` checks that every needed word, or its other side, has been sung at least twice before the beat that needs it.
Beat names are those in `src/core/script.js`.

| Word | First grounding | Second, independent | More | First needed |
|---|---|---|---|---|
| ME | It rises singing this one plus another; then sits still and sings this one plus a different one. The part that stays is about itself (n1_rise). | It answers a player's keys with a different first shape (n1_breath). | The back in the water, up and down (n2_below) | never strictly; n1_finish can be answered without it |
| YOU | Sung with the flat line at a silent station (n1_breath). | Sung the moment the player has made a noise, any noise (n1_breath). | YOU ABOVE while it is at the bottom (n2_below); Tove's page, which is close but wrong | n1_finish (GO alone also serves) |
| COME | The mark climbs the sounder, twice (n1_rise). | It comes in sideways over the edge of the paper, at one depth (n1_finish), so it is not "rise". | The lamp going down (n2_lamp). The freighter, before, during and after (n3_high) | n3_warn |
| GO | The mark slides out sideways over the edge, at one depth (n1_finish), so it is not "sink". | The mark sinks (n1_talk). | The lamp is switched off (n2_lamp). The freighter leaves | n1_finish: it slides out a second time and leaves the line open. Singing its last line back does not pass |
| SOUND | It holds still and only makes noise (n1_rise). | **The sounder is empty and the pen still draws it** (n1_finish), so it is not "here" or "stay". | Sung at the player straight after their keys. Bell struck, ship's engine, shoal crackling (n3, n4) | n3_bell, by its other side |
| SILENT | The ship has gone and its noise with it (n3_low). | SOUND turned over; the bell's clapper hangs still (n3_bell). | Dead herring in the crate against a crackling live shoal, which gives the other sense (n4); the generator stops (n6_fail) | n3_bell; n6_still |
| LIGHT | The lamp, down, off and on (n2_lamp). | The moon comes out of cloud, with the lamp wound in (n2_below). | Dawn after the storm (n5_dawn) | never strictly |
| DARK | **Turning over.** Three pairs already heard are each other's backs: rise and sink, me and you, above and below. LIGHT is in the notebook and has no other half yet. | **The gap.** Light above, a dive past where any light reaches, then "below" and a flat line (n2_dark). | Confirmed at once by the singer. It is never sung before the player finds it. On a miss it recites the pairs and leaves LIGHT open. | n2_dark |
| ABOVE | The moon (n2_below). | Its back breaks the surface (n2_below). | The station from below; ships | never strictly |
| BELOW | The lit lamp, under water (n2_lamp). | The bottom of the dive (n2_below). | ABOVE turned over; the bed of the sea (n2_dark); the still mark (n6_still) | n2_below |
| YES | Follows a finished sentence (n2_below, n2_dark). | Follows the player's own account of the ship, and the kept warning (n3_low, n3_warn). | Any true thing said in free talk | n4_bring (one of several answers) |
| NO | It asks itself whether there is light at the bottom, and answers (n2_dark). | The tape: Tove calls it the wrong thing (n4_friend). | YES turned over; any false thing said in free talk; lamp or bell lowered when it wants the crate | never strictly |
| HARD | The freighter, and its engine in the floor, without the other shapes round it (n3_high). | The iron bell, alone (n3_bell). | The batteries boat (n3_warn); the station's leg rung (n4_name); the ice, which is not metal (n5_warm) | never strictly |
| SOFT | The seal, which is otherwise a stranger like the ship (n3_bell). | Of itself, beside the seal (n3_bell). | HARD turned over; of itself again (n4_name); its side against the iron leg (n5_dawn); in free talk, of the mark the chart calls rock | n5_dawn (one of several answers) |
| STRANGER | The freighter, sometimes without HARD or BIG (n3_high). | The seal: nothing in common with a freighter but this (n3_bell). | The small boat | n3_warn |
| KIN | Two marks of its own size, which it goes out to meet (n4_name). | STRANGER turned over. | If the player finds it early, the singer only ever calls it out to sea and listens, and nothing answers. Tove's "friend", which is nearly right; the sum of SMALL and KIN | n4_friend (BIG alone also serves; KIN alone gets a yes, and the question again) |
| BIG | The freighter at its nearest, twice over; not used of the small boat (n3_high, n3_warn). | Of itself, with a seal beside it for scale (n3_bell). | The moon against the lamp; "is it a big one?" (n3_warn) | n4_friend |
| SMALL | The bell and the seal (n3_bell). | The one-lamp boat. It asks first whether that will be a big one, hiding where it hid from the freighter, and whichever way the player answers the boat then comes (n3_warn). | BIG turned over | n3_warn (one of several answers); n4_name. There the last thing it says of itself is SOFT, so turning over the last shape gives HARD, which is true and is not enough |
| HUNGER | Sung slow and low under the winch; wrong things lowered are refused (n4_hunger). | Sung along the bottom edge once it has eaten (n4_hunger). | FOOD turned over | n4_bring (one of several answers) |
| FOOD | The crate goes down and the rope jumps (n4_hunger). | The live shoal driven to the station (n4_bring). | The landing | n4_bring (one of several answers) |
| WARM | Lying in the outfall (n5_warm). | Said to the station when the storm is over, with the stove out and the player's breath showing (n5_dawn), and under the legs once the generator catches, in water that has gone cold (n6_fail): the other sense. | COLD turned over | never strictly |
| COLD | Its back through the ice, and quickly down again (n5_warm). | The storm, before and during (n5_storm). | WARM turned over; of itself, in warm water, when the generator has stopped (n6_fail): the other sense | never strictly; n5_long offers it |
| HOLD | The winch rope goes tight as wire and the handle will not turn (n5_warm). | Its mark on the cable, and the load dial falls from nine to seven (n5_storm). | LETGO turned over | n5_hold |
| LETGO | The rope goes slack (n5_warm, twice). | HOLD turned over. | Leaving the cable at dawn; what the dial does if the player insists (n5_hold) | n5_storm (one of several answers) |

## Not words, but they have to be learnt too

| Rule | Groundings |
|---|---|
| The flat line is a question | It stops and waits, twice, with nothing else happening (n1_breath). It accepts an ending and goes on (n1_finish). |
| Turned over is opposite | Nothing can be turned over until the thin paper is on the recorder (n2_dark), so the idea arrives with its reason. Rise and sink, me and you, above and below are all heard on both sides. Tove's page about the backs of old rolls; the strip stuck to the lampshade (n2_dark). |
| Top edge is not yet | Sung over an empty sea twenty minutes before a ship (n3_high). On a miss in n3_warn it does the same with a dive of its own, and with a cloud. The storm (n5_storm). Needed in n3_warn. On the last night it sings that warning back, exactly as the player sent it (n7_question). |
| Bottom edge is before | The ship, once it has gone (n3_low). There the bottom edge is required: "gone", in the middle, gets a yes and the question again. Tove's page about the spring. Hunger, after eating (n4_hunger). |
| Twice is more | The lamp back on (n2_lamp), the freighter's engine (n3_high), the barometer (n5_storm). |
| Describing words come first, and build names | Ship, boat, bell, seal, moon, storm; then its name for the station (n4_name). |
| Two things have that name | The still mark on the sounder from the first night, the generator failing, and where the singer goes afterwards (n6_fail, n6_still). Nobody remarks on it. |
