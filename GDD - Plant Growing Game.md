## Pitch

A cozy mobile game where you raise one-of-a-kind magical plants in 3D that you want to show everyone. Each plant grows from its own genes plus your care, so no two look alike and none has a pre-drawn final look.

**For:** cozy players, mainly women about 25–45, who enjoy slower, methodical care and collecting. 

**Platform:** Mobile first, web secondary. Single-player.

**Business:** free to play, in-app purchases, no ads.

## Design pillars

**Emergence** 

Every plant is unique. Shapes, leaves and flowers emerge from rules, never from pre-made models. 

**Skill and knowledge** 

Genes set what a plant could become; the player's actions decides what it does become. A certain skill level and knowledge is required to achieve a desired look of a plant.

**Game is a craft (primary) and shop (secondary) simulator, not a full-on business/work simulator**.

Slow-medium pace, daily check-ins are engaging and relaxing - think knitting, pot turning, crafting - the player wants to relax and wind down after a busy day, pulls out a phone to create magical flowers in a shop. 

**Light management/business layer**

Quests, assigments, jobs, contests, shops (needs proper spec).

**Characters and world**

Simplified - fantasy world where little cute and quirky critters grow plants, light and nutrients are scarce in this world and the plant growing is difficult and magic needs to be utilized. Because of this a plant grower is a very respectful and major role in the crtitter society. 
Player starts as an novice plant maker with an older artisna as guide. After a short tutorial goes on their own.
Lighthearted, slighty surreal and comedic vibes could work well.

**Built-in sharing layer**

A finished plant is an achievement, and sharing it is built in. This is quite important, with no ad-budget we must win on shareability.

## Game feel, broad features and questions to tackle

**Player engagement**
Player should not be a completely passive observer who plants seeds and then watches. They should have a degree of control.

**Failure and skill acquisition**
It should take time before player sees exceptional results, and failure should be built-in from the first try. Similar to pot turning. You always get something, but great results should take time. Beauty has to be earned.

**Purpose of the gameplay**
There needs to be a purpose for the craft, besides exploration and play. This could come from running a shop and taking assigments, or completing quests and entering contests or selling at a market. Grown plants could also serve purpose of their own - buffs, materials, items.

**Element of surprise**
No result should be guaranteed and happy or unhappy accidents should be built-in. 

**Emergence and 3D rendering**
Ideally, no pre-existing assets. Everything renders and draws from code. Need to figure out a system that can build near-infinite variations and uniqueness from predefined rules. Need to tune it so that HW requirements are never a bottleneck. 

**UI/UX**
Game should be snappy and reactive on most devices.
Clean UI without clutter. As few controls as possible.
Main screen: Pot in the bottom-middle, camera quickly rotates around.
Bottom tab with main sections.

**Core game loops**
a) plant seed(s) > plant(s) growing + player care > adult "finished" plant(s) + decision to keep/sell/cross-breed/use for something else/propagate/discard
b) 

**Graphics**
Find a balance between beautiful and easy to render on older devices. Because we operate in a light, fantasy video game, we can afford to compromise on realism. Blocky, pixelated or janky graphics might be a good tradeoff for fast responses and snappy feel. As long as the variance and perceived beauty can come across somewhat seriously. The beauty and uniqueness is more important, because of the shareability component. Whatever the visual ends up being must get attention and cannot be average looking.

**Question: How does long is the growth cycle?**
Very short - done within a single session or longer, spanning several sessions or perhaps weeks.
The pot turning comparison from earlier begs the shorter play and I am more inclined to that approach. However, longer cycles would mean reason to return to the game. Try to find a compromise.

**Question: How much control over the growth does the player have?**
a) Lots of control: Player "sculpts" the plant as it grows, applies magical "stuff" to it and the plant reacts, twists and turns. Apply different light, water and nutrients and the plant changes shapes, etc. Applied wrong the plant burns or turns to something ugly. - This could be very engaging and fun. What are the drawbacks? 
b) Minimal control: Just the inputs - soil, seed, water, light and nutrients and some magick sprinkled perhaps. The plant then grows on its own. Player can interact via pruning or trimming. More resembling actual, real-life process.
c) Something in between.

 

## Specific features and ideas

**Light hues**
Specific light hues are available to feed the plant with affecting growth, features, colour and so on. Could be controled via environment or specific in-game device/spell.

**Soil mixtures**
Mixing the soil from various meterials and additives can have an effect or increase a chance of something happening.

**Pruning and trimming**
Done either at the end of growth or anytime during. Purpose can be to achieve a specific look (an assignment or player preference) or to reach a specific outcome (a flower petal will be bigger if I prune lower leaves).

**On-demand growing**


Example #1:
	You hand-craft a plant from common seed. 
	You start with the same base and then use controls to grow and evolve a plant.  
	Control various elements like light (and different colors of it), water, nutrients + others, possibly magical properties.  
	As the plant grows you dynamically react to what's happening, trying to adapt to plant to your liking or to a set goal/assignment. 
	You have to switch between different controls at certain times in order to achieve a desired outcome. 
	Some controls would be more manual and some more automatic with adjustment sliders. 
	Certain aspects of the plant would be affected by one or more controls and to a degree by randomness. 
	Length of a single full grow length is unclear, possibly has a light ceiling to where growth is slowed dramatically. 
	Fun promise of this loop is built around faster-paced controls, real-time and dynamic growth with degree of unpredictability. Think pot turning but for growing plants (and without the turning), where amateur clumsiness can lead to happy accident or a disaster, which would be part of the sell. 
	One important thing, though, is that player should be able to slow down or pause mid-run. It should not be timed, unless we introduce specific mode later. 
	Controls need to be tuned well to be sensitive enough to require care and deliberate placement/timing without feeling trivial.

Log #2:
	



## Nice-to-have features

Sharing is the main marketing channel, so it is built into the game rather than added later.

- **Possible weekly themed shows:** themes such as tallest, most blooms or bluest. Score = traits against the theme + some judge randomness. Prizes: rare seeds, pots, ribbons. Computer-run rival entries first, real players later.
- **Growth timelapse:** the game records each plant from seed to bloom and exports a vertical video.
- **Photo mode and plant card:** good lighting, a slowly turning view, a generated interesting pseudo-Latin name, rarity, and a badge such as "Naturally grown · 41 days".
- **Seed codes:** a plant's genes packed into a short text code or QR; a friend who plants it grows a sibling, not a copy.
- **Friend codes:** a new player starts with a cutting from the friend's plant; the friend gets a bonus boost when it first blooms.

## Monetization

No ads; IAP, more TBD.

## Look and tech

Stylized but semi-realistic, not overly plasticky or cartoony, lightly magical, screenshot-worthy, good lighting and interesting texture patterns.

## Scope and first milestone

TBD
