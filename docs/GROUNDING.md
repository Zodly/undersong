# Grounding

For each word: what a player can see or hear that pins it down before the game first needs it. "Needs" means a beat which cannot be passed
without choosing it (or a word like it). Only things every player meets are counted; what a player learns from free talk or from a miss is extra.
`test/game.test.js` checks that every needed word, or its other side, has been sung at least twice before the beat that needs it.
Beat names are those in `src/core/script.js`.

| Word | First grounding | Second, independent | More | First needed |
|---|---|---|---|---|
| ME | It rises singing this one plus another; then sits still and sings this one plus a different one. The part that stays is about itself (n1_rise). | It answers a player's keys with a different first shape (n1_breath). | The back in the water, up and down (n2_below) | never strictly; n1_finish can be answered without it |
| YOU | Sung with the flat line at a silent station (n1_breath). | Sung the moment the player has made a noise, any noise (n1_breath). | YOU ABOVE while it is at the bottom (n2_below); Tove's page, which is close but wrong | n1_finish (GO alone also serves) |
| COME | The mark climbs the sounder, twice (n1_rise). "I am coming", sent as the first answer, is taken up as a question, looked into, and replaced (n1_breath). | It comes in sideways over the edge of the paper, at one depth (n1_finish), so it is not "rise". | The lamp going down (n2_lamp). "I come, I hold", after breathing (n5_hold). The freighter, before, during and after (n3_high) | n3_warn |
| GO | The mark slides out sideways over the edge, at one depth (n1_finish), so it is not "sink". | The mark sinks (n1_talk). | The lamp is switched off (n2_lamp). The freighter leaves | n1_finish: it slides out a second time and leaves the line open. Its last line, sung back, does not pass. "I go" does, but it comes to look at the station first, asks, and then says who it was that went |
| SOUND | It holds still and only makes noise (n1_rise). | **Not "here":** it hangs right under the floor for five minutes with nothing on the paper, and only then draws "I" and this (n1_finish); the sounder is empty and the pen still draws it (n1_finish); the freighter is out of sight and off the sounder and her engine is still in the floor (n3_high); the two others have gone south and can still be heard (n4_name). | Sung at the player straight after their keys. The bell struck; the seal shouting; the shoal crackling (n3_bell, n4_bring). The small boat towing the big ship (n5_dawn) | n3_bell, by its other side, and then itself |
| SILENT | SOUND turned over. It is not sung before the player finds it. The bell hangs on its rope, plain on the sounder, and touches nothing (n3_bell). | **Not "gone":** "gone" is refused there, with the bell nudged and "below" drawn. The live herring and the dead (n4). The ore carrier going by on a tow rope, whole and in full view, with her engine stopped (n5_dawn). | The generator stops (n6_fail). In free talk it is never said of a thing that is only absent | n3_bell; n6_still |
| LIGHT | The lamp, down, off and on (n2_lamp). | The moon comes out of cloud, with the lamp wound in (n2_below). | Dawn after the storm (n5_dawn) | never strictly |
| DARK | **Turning over.** Three pairs already heard are each other's backs: rise and sink, me and you, above and below. LIGHT is in the notebook and has no other half yet. | **The gap.** Light above, a dive past where any light reaches, then "below" and a flat line (n2_dark). | Confirmed at once by the singer. It is never sung before the player finds it. On a miss it recites the pairs and leaves LIGHT open. | n2_dark |
| ABOVE | The moon (n2_below). | Its back breaks the surface (n2_below). | The station from below; ships; its going up to breathe (n5_hold) | n5_hold (one of several answers) |
| BELOW | The lit lamp, under water (n2_lamp). | The bottom of the dive (n2_below). | ABOVE turned over; the bed of the sea (n2_dark); the still mark (n6_still) | n2_below |
| YES | Follows a finished sentence (n2_below, n2_dark). | Follows the player's own account of the bell, of the ship, and the kept warning (n3_bell, n3_low, n3_warn). It is never followed by the same question again (n4_name). | Any true thing said in free talk | n4_bring (one of several answers) |
| NO | It asks itself whether there is light at the bottom, and answers (n2_dark). | The tape: Tove calls it the wrong thing (n4_friend). | YES turned over; any false thing said in free talk; lamp or bell lowered when it wants the crate | never strictly |
| HARD | The freighter, and its engine in the floor (n3_high). | **Not "loud":** the bell with its clapper tied up in a sock, small, making no sound at all, which does not give when leaned on; sung three times before it rings (n3_bell). | Again while the bell hangs silent and the seal shouts. The batteries boat (n3_warn); the station's leg (n4_name); the ice, silent, one piece small and one big (n5_warm); the ore carrier with no engine (n5_dawn) | n4_name (one of several answers) |
| SOFT | The seal, which is small, and drowns the generator (n3_bell). "The hard one is silent. The soft one..." is left open, and "silent" and "hard" are both refused. | **Not "quiet":** of itself, at the top of its voice, with every cup talking as for the freighter (n3_bell). | HARD turned over; of itself (n4_name); of the shoal, louder than the generator (n4_bring); its side against the iron leg, the loudest thing there has been in the room (n5_dawn) | n5_dawn (one of several answers) |
| STRANGER | The freighter, sometimes without HARD or BIG (n3_high). | The seal: nothing in common with a freighter but this (n3_bell). | The small boat | n3_warn |
| KIN | Two marks of its own size, which it goes out to meet (n4_name). | STRANGER turned over. | If the player finds it early, the singer only ever calls it out to sea and listens, and nothing answers. Tove's "friend", which is nearly right; the sum of SMALL and KIN | n4_friend (BIG alone also serves; KIN alone gets a yes, and the question again) |
| BIG | The freighter at its nearest, twice over; not used of the small boat (n3_high, n3_warn). | Of itself, with a seal beside it for scale (n3_bell). | The moon against the lamp; "is it a big one?" (n3_warn); of itself from the far edge of the sounder (n4_name); the big ship silent behind the small loud one (n5_dawn) | n4_friend |
| SMALL | The bell, silent, and the seal, loud (n3_bell). | The one-lamp boat. It asks first whether that will be a big one, hiding where it hid from the freighter, and whichever way the player answers the boat then comes (n3_warn). | **Not "near" or "heard":** the boat tied up under the window and the same boat a speck that cannot be heard (n3_warn); the station, sung of from as far off as it goes (n4_name); two pieces of ice, equally near and silent (n5_warm); boat and ship passing together, the small one making all the noise (n5_dawn) | n3_warn (one of several answers); n4_name (one of three: small, hard and kin are all true, all move on, and the singer says the rest itself. Soft is refused, with a bump against the iron) |
| HUNGER | Sung slow and low under the winch; wrong things lowered are refused (n4_hunger). | Sung along the bottom edge once it has eaten (n4_hunger). | FOOD turned over | n4_bring (one of several answers) |
| FOOD | The crate goes down and the rope jumps (n4_hunger). | The live shoal driven to the station (n4_bring). | The landing | n4_bring (one of several answers) |
| WARM | Lying in the outfall (n5_warm). | Said to the station when the storm is over, with the stove out and the player's breath showing (n5_dawn), and under the legs once the generator catches, in water that has gone cold (n6_fail): the other sense. | COLD turned over; "is it warm?", of the silent ship on the tow rope, while it lies in warm water and says that it is not (n5_dawn) | n5_dawn: this or its other side, and what it does next depends on which |
| COLD | Its back through the ice, and quickly down again (n5_warm). | The storm, before and during (n5_storm). | WARM turned over; of itself, in warm water, behind the legs, when the ship goes by (n5_dawn), and when the generator has stopped (n6_fail): the other sense | n5_dawn (or its other side); n5_long offers it |
| HOLD | The winch rope goes tight as wire and the handle will not turn (n5_warm). | Its mark on the cable, and the load dial falls from nine to seven (n5_storm). | LETGO turned over; a small thing holding a big one, on a tow rope (n5_dawn) | n5_storm, n5_hold (one of several answers) |
| LETGO | The rope goes slack (n5_warm, twice). | HOLD turned over. | It lets go to breathe, and the dial goes up (n5_hold). Leaving the cable at dawn | n5_storm (one of several answers) |

## Where a wrong reading used to pass

| Wrong reading | Where it now breaks |
|---|---|
| HARD "loud", SOFT "quiet" | n3_bell, before and after the bell rings, and at the question about the seal; again at n5_dawn, whatever is answered |
| SOUND "here", SILENT "gone" | The end of n3_high; both questions of n3_bell; the end of the meeting in n4_name; the tow at n5_dawn |
| SMALL "near", "heard" | The boat's leaving (n3_warn); the reply to n4_name; n5_warm; n5_dawn |
| KIN "friend" | After n4_friend it uses the same two pieces of itself and of the two that went south |
| SOUND "here", COME for it, on the first night | n1_breath: a wrong word is asked about and not found; n1_finish: five silent minutes under the floor |
| STRANGER, HARD, BIG for one another | n3_bell, and the two lines after the answer to n3_low |
| WARM, COLD, of water only | n5_dawn: cold in warm water, and calm again beside a ship that is not warm to the touch |
| SOFT of the station, before it knows better | Refused in the same way from the third night to the fifth, in free talk and at n4_name |
| ME for YOU, on the first night | n1_finish: it takes the player at their word and comes to see whether the station has gone |

## Not words, but they have to be learnt too

| Rule | Groundings |
|---|---|
| The flat line is a question | It stops and waits, twice, with nothing else happening (n1_breath). It accepts an ending and goes on (n1_finish). |
| Turned over is opposite | Nothing can be turned over until the thin paper is on the recorder (n2_dark), so the idea arrives with its reason. Rise and sink, me and you, above and below are all heard on both sides. Tove's page about the backs of old rolls; the strip stuck to the lampshade (n2_dark). |
| Top edge is not yet | Sung over an empty sea twenty minutes before a ship (n3_high). On a miss in n3_warn it does the same with a dive of its own, and with a cloud. The storm (n5_storm). Needed in n3_warn. On the last night it sings that warning back, exactly as the player sent it (n7_question). |
| Bottom edge is before | The ship, once it has gone (n3_low). That comes after the bell and the seal, so "hard", "big" and "stranger" have been told apart by then; whatever is answered, it then draws the seal along the bottom edge as well, which is a stranger and nothing else the ship was. There the bottom edge is required: "gone", in the middle, gets a yes and the question again. Tove's page about the spring. Hunger, after eating (n4_hunger). |
| Who does it comes first, whom it is done to comes last | ME HOLD YOU, ME HOLD SMALL KIN (n5_storm); "I hold" is answered "you hold", and "you hold me" with "I hold you" (n5_hold, n5_long, and any free talk). |
| Twice is more | The lamp back on (n2_lamp), the freighter's engine (n3_high), the barometer (n5_storm). |
| Describing words come first, and build names | Ship, boat, bell, seal, moon, storm; then its name for the station (n4_name). |
| Two things have that name | The still mark on the sounder from the first night, the generator failing, and where the singer goes afterwards (n6_fail, n6_still). Nobody remarks on it. |
