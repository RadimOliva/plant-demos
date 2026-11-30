# Plant Lab log

One entry per experiment: the question, what was built, the verdict. Verdicts are keep / kill / merge.

## How to run

Serve the `Lab` folder and open it (the modules do not load from a double-clicked file). `serve.py`
turns caching off, so a plain reload always runs the current code:

    python Lab/serve.py 8741

Then open http://localhost:8741. URL options: `?exp=<id>&seed=<n>&scene=Studio|Window|Dusk&sheet=1`.

## Files

- `bench.js` — the fixed stage: pot, camera, three light rigs, post-processing, contact sheet with keep/kill rating.
- `organs.js` — shared parts: leaf/petal blade geometry, stem tubes, the patterned organ material, instancing.
- `exp-*.js` — one file per experiment. Each exports `id, title, spec, genome(seed), build(genome, seed)`.
  Register it in `index.html`.

## 01 · Hero plant (ceiling test) — `exp-hero.js`

**Question.** With every layer pushed at once on one hand-designed species, can a code-generated plant
look good enough at all?

**Built.** Swollen ribbed base, 5–9 arching stems with shaped leaves (lobes, midrib fold, droop, veins,
vein net, variegation, coloured underside, backlit translucency), 1–3 flower stalks with two-whorl ruffled
blooms, buds, calyx and glowing stamens. Four palettes. 32 genes, all on sliders.

**Measured.** 60 fps at 1271×1197 (device pixel ratio 1.5) on the desktop PC. Not measured on a phone.

**Verdict.** Keep. Radim rated seeds 1–60 in the single view: 39 kept, 65% hit rate (roughly ±12 points).

**What the ratings say** (keep rate by gene; only the strong signals, the rest is within noise at n=60):
- Leaf widest point (`leafA`): widest near the base 18/20 kept, widest near the middle 7/20. Strongest signal.
- Base height (`caudexH`): short squat base 18/20, medium or tall 21/40.
- Stem spread (`stemSpread`): tight upright stems 8/20, medium or wide 31/40.
- Density: 5–7 stems 32/43, 8–9 stems 7/17; 5–7 leaves per stem 26/34, 8–9 leaves 13/26.
- Weaker, treat as hints: stronger glow, longer flower stalks, narrower petals and more petal ruffle did
  better; Ghost palette 7/8, Moonwater 5/11 (small counts).
- Carry forward to later experiments: open, spreading, uncrowded plants with base-heavy leaves.

**Agent's notes, to confirm or overrule:**
- Leaves and the base carry the result; the gain over round one comes from organ shape, surface pattern
  and the light rig, not from the branching.
- Flowers are the weakest part close up: petals read as crumpled rather than ruffled.
- Silhouettes across 25 seeds are near-identical, as expected from a single body plan. Variety here is
  colour and leaf shape only. This is the case for the body-plan track next.
- Two of four palettes give orange flowers, so the sheet skews orange.

**Known quirk.** three r160's GTAO pass draws a texture background as a quad at the origin; `bench.js`
nulls the background for that pass.

## 02 · Body plans — `exp-plans.js`

**Question.** Can the same organ library produce clearly different silhouettes that all still read as plants?

**Built.** Six architectures chosen by one `plan` gene: Rosette (0), Trailing (1), Frond (2), Columnar (3),
Umbel (4), Shrub (5). Structure genes are normalised 0..1 (`count`, `spread`, `arch`, `height`) and each
plan interprets them. Three flower forms (star, bell, daisy) and six palettes. Leaf ranges start from the
preferences found in experiment 01 (base-heavy leaves, lower counts).

**Bench additions.** Gene locks in the URL, e.g. `?exp=plans&g.plan=3&sheet=1` shows 25 seeds of one plan.

**Agent's notes, to confirm or overrule:**
- Silhouette test passes on the mixed sheet: the six plans are told apart at thumbnail size in black.
- Strongest: Frond, Columnar, Umbel, Shrub. Rosette is fine but plain without its flower stalk.
- Weakest: Trailing. Stems spill onto the table and read as sprawl. It needs a hanging pot or a pedestal
  to cascade properly; that is a stage change, not a plant change.
- Variety inside a plan is still mostly colour, leaf shape and proportions.
- Not measured on a phone.

**Verdict.** Pending Radim's rating. Rate each plan on its own sheet (gene lock) so the hit rate is per plan.

## Bench fixes after experiment 02

- **See-through leaves (reported by Radim).** Cause: the AO pass drew its depth with back faces culled, so
  leaves and petals seen from behind were missing from it and occlusion from hidden geometry was painted
  onto them. Fixed by making the AO normal material double-sided.
- Shadows switched to blurred (VSM); petal micro-bump reduced (it showed as a dot grid).
- The 60 hero ratings from experiment 01 were made with the see-through bug present, so that 65% is
  probably pessimistic. Rule from here: a rendering defect is reported and fixed, not rated as a kill.
- Trailing: stems were pushed through the pot wall; they now climb over the rim. Shrub: forks curve, tip
  flowers sit on their own stalk clear of leaves (also on Trailing). Ratings for plans 1 and 5 made before
  these fixes are stale; use "Clear ratings (this set)" in the panel and re-rate.

## 03 · Species variety — `exp-species.js`

**Question.** On a sheet of 25 plants of one plan, how many read as different species? (Experiment 02
scored an estimated 2–3; target 8 or more.)

**Built.** A species layer on the six plans:
- growth habit, 3–4 per plan (e.g. Rosette: open, vase, ball, tiered; Columnar: columns, barrel,
  candelabra, pads; Shrub: round, weeping, upright, umbrella; Trailing: cascade, pearls, climber)
- 8 leaf types (ovate, lance, round, heart, lobed, palmate, linear, toothed)
- 7 surface patterns (plain, patches, margin, stripes, polka, centre, net)
- 5 flower forms (star, bell, daisy, spider, double) and 3 arrangements (raceme, umbel, solitary)
- leaf and flower palettes chosen separately; rare traits on about 1 in 4 (glowing veins, glowing
  fruit, flushed tips)

**Measured.** 360 builds across all plans and habits with no errors or invalid geometry. Triangles:
median 40k, max 211k after lightening petals and leaflets on many-flowered species (was 427k).
Not measured on a phone.

**Agent's notes, to confirm or overrule:**
- Every plan's sheet shows clearly more than the earlier 2–3 looks; habits change the silhouette, leaf
  type and pattern change the close-up.
- Leaf and flower palettes are independent, so some colour pairings will clash. No harmony rule yet.
- Combinations are not vetted one by one; expect some odd species.

**Verdict.** Keep. Radim went through roughly the first 50 and judged at least 80% to be their own
species (target was 8 of 25). Colour pairings judged fine, including the wild outliers, so no harmony
rule is needed for now.

## 04 · Growth stages — in `exp-species.js` (third argument `age`, 0 to 1)

**Question.** Does a plant look good while growing, can growth be smooth, and do the plans grow in
visibly different ways?

**Built.** A growth clock inside the species generator. Every stem, leaf and flower has a birth time:
stems lengthen from the base, leaves appear as the tip passes and then expand, flowers bud from about
76% and open by 100%. A young plant is an earlier state of the same mature plant: all random numbers
are drawn at every age and unborn organs are scaled to nothing, so shape never jumps between ages.
At age 1 the plants match experiment 03.
- Rosette: leaves open outward from the centre. Frond: fronds lengthen from the base like a fern
  unrolling. Columnar: columns rise, barrels swell, pads bud from pads. Bulb: bulb fattens, leaves come
  up in turn, then the stalk. Shrub: branch orders grow one after another, with juvenile leaves on
  young shoots. Trailing: stems extend and spill over the rim.

**Bench additions.** Grow slider, Play / pause growth (seed to bloom in about 16 s), and a
"Toggle growth stages" sheet: 5 plants, each at 12, 30, 50, 75 and 100%. URL: `&age=0.5`, `&stages=1`.

**Measured.** 1,296 builds (6 plans, all habits, 9 ages each) with no errors or invalid geometry.
Rebuilding each frame during Play is fast enough on the desktop. Not measured on a phone.

**Agent's notes, to confirm or overrule:**
- Strongest growers: Rosette, Frond, Columnar, Bulb. They are recognisable from about 30%.
- Weakest: Shrub. It is a thin stick with a few leaves until about 50%. Juvenile leaves helped; it still
  needs a fuller young stage.
- Every plan is close to an empty pot at 12%. There is no seedling stage of its own yet.
- Growth is rebuilt from scratch each frame, which is fine here but is not how a shipped game would do it.
- Care (light, water, pruning) does not affect growth yet.

**Verdict.** Pending Radim's review of the stages sheets and the timelapse.

**Fix after review (reported by Radim): stalks and buds reshuffling late in growth.** A flower drew a
different count of random numbers as a bud than when open, so each bud that opened re-rolled every stalk
and flower built after it; flowers open at staggered times, hence about three seconds of flicker. A
second cause: each flower's timing offset was derived from its position, which is still moving then.
Both fixed, and stamens now extend gradually. Check: 72 plants stepped through growth in 250 steps;
largest single-step jump of any stalk tip fell from 0.82 units to 0.09, with none above 0.09.
Remaining discrete change: a bud swaps to its open petal shape in one step.

**Second fix (reported by Radim, seed 356440): flowers jumping halfway through opening.** This was the
bud-to-open swap noted above: at one frame the flower switched from bud-shaped petals to open-shaped
ones. Petals now unfurl: their curvature moves from the bud shape to the open shape as bloom advances,
and sepals and tint follow. Only flowers that stay buds at maturity use the bud shape. Check on seed
356440 (Bulb, solitary, star): largest per-step change of any organ 0.054 units, of petal shape 0.016.

## 05 · Phone check (bench benchmark, `?benchmark=1`)

**Device.** Radim's Android phone: Mali-G615 MC2 graphics, 411x759 screen at pixel ratio 2.625
(1080x1992 physical pixels). Lower mid-range.

**Measured** (three mature plants, 68k triangles on average, Chrome on Android):

| Level | fps |
| --- | --- |
| Full quality (pixel ratio capped at 2) | 8 |
| No ambient occlusion | 15 |
| No occlusion, no bloom | 21 |
| Same, at 1x pixels | 52 |
| Bare: no post, no shadows, 1x | 60 (screen cap) |

**Reading.**
- The cost is per pixel, not per triangle: cutting pixels by 4 took 21 fps to 52. Geometry is not the problem.
- Fitting the two no-post rows gives roughly 10 ms fixed per frame plus 30 ms per million pixels shaded.
- Ambient occlusion alone costs about half the frame at full quality; bloom about a quarter of what is left.
- As built, the desktop look does not run on this phone. Nothing has been optimised for mobile yet.

**Verdict.** Fails at desktop settings; a mobile quality tier is needed before judging the look on phones.

## 06 · Mobile quality tier — `organs.js` (lite material), `bench.js` (tier switch)

**Question.** What does a plant look like at a setting a lower mid-range phone can run?

**Built.** A second tier, chosen with `?tier=mobile` or the Quality panel; phones get it by default.
- Leaf, petal and stem patterns are painted once per material into a 256x384 texture (four variants, so
  leaves differ) and only read at run time, instead of being computed per pixel per frame.
- Standard material instead of the clear-coat/sheen one; no vein relief.
- No screen-wide passes: ambient occlusion, bloom, vignette and grain are off. A built-in darkening
  toward each leaf base stands in for occlusion.
- Plain soft shadows instead of blurred ones; pixel ratio capped at 1.5.
- The desktop tier is unchanged.
- The benchmark has three extra rows: mobile tier at 2x, 1.5x and 1x pixels.

**Measured.** 60 mobile-tier builds across all plans with no errors. Phone re-run (same Mali-G615 MC2
phone, same three plants):

| Level | fps |
| --- | --- |
| Full quality (desktop tier) | 10 |
| No ambient occlusion | 17 |
| No occlusion, no bloom | 25 |
| Same, at 1x pixels | 57 |
| Bare: no post, no shadows, 1x | 60 |
| Mobile tier at 2x pixels | 60 |
| Mobile tier at 1.5x pixels | 59 |
| Mobile tier at 1x pixels | 60 |

60 is the screen's cap, so the mobile tier has headroom that this test cannot see. With shadows on at
2x pixels it runs at the cap, against 25 fps for the nearest desktop-tier setting.

**Agent's notes, to confirm or overrule:**
- Side by side on the desktop the mobile tier is close: same shapes, patterns and colours. It is flatter
  (no contact shading, no leaf sheen), shadows are harder-edged, and glowing species lose their halo.
- Not yet seen on the phone screen itself.

**Verdict.** Keep. Radim: runs smoothly on the phone with shadows on at pixel ratio 2; plants look
decent and passable. Noted weakness: species with simple shapes can look flat and plain in this tier.
Further optimisation is paused here by Radim's decision.

## Where the exploration stands (30 Nov 2026)

| Question | Result |
| --- | --- |
| Can one code-generated plant look good enough? | Yes. Hero plant, 65% kept (rated with a rendering bug on screen). |
| Can the system make clearly different silhouettes? | Yes. Six body plans, nearly all kept. |
| Does each plant feel like its own species? | Yes. At least 80% of about 50 judged distinct. |
| Does a plant look good while growing? | Yes for rosette, frond, columnar, bulb; shrubs are thin when young. |
| Does it run on a lower mid-range phone? | Yes with the mobile tier: screen-capped 60 fps at 2x pixels. |

**What carries the look, in order:** the leaf surface patterns, the light rig, organ shapes, then the
finishing passes. Branching is the simplest part.

**Open items, none started:**
- Care does not affect growth. Light, water and pruning are not wired in; this is the link to the game loop.
- Shrubs need a fuller young stage, and every plan is near-empty below about 12% age (no seedling stage).
- Mobile tier: simple-shaped species look flat; glowing species lose their halo; no contact shading.
- Trailing plants would read better from a hanging pot or pedestal.
- No general collision check between organs.
- Growth rebuilds the whole plant each frame; a shipped game would update incrementally.
- Ratings live in one browser's local storage and are keyed by seed, so they go stale when a generator changes.
- Everything is three.js in the browser. Geometry code ports directly to Unity or Godot; the leaf shader
  and the pattern painting need rewriting in the engine's shader language.

## 07 · Same seed, different adult — in `exp-species.js` (arguments `life`, `vary`)

**Question.** Can one seed grow into a different-looking adult each run, so plants look natural and not
stamped out, while staying the same species?

**Built.** A second input, `life`, next to the seed. No controls or game mechanics; the variation is random.
- Three random streams: species choices from the seed alone; the individual's structure from seed + life;
  gene nudges and shape variants from seed + life.
- The individual's genes are the species' genes nudged within limits (count, spread, arch, height, leaf
  and petal proportions, flower amount, glow, hue, petal count +-1, vein count +-1). Stem, leaf and flower
  counts follow from these, so they differ per life but stay inside the species' range.
- Fixed per species: body plan, habit, leaf type, pattern, flower form, flower arrangement, both palettes,
  rare trait.
- Every leaf: its own size, width, colour, direction and roll; about 1 in 30 is missing. Leaves and petals
  each come in three slightly different shapes instead of one.
- Every flower: its own size, openness, tilt, tint, and sometimes one petal more or fewer. Every petal:
  its own angle, lift, length, width and roll.
- Stems wander more.
- All of it obeys the growth rule: an individual does not change shape as it ages.

**Bench additions.** "Life (individual)" field, "New life, same seed", an "Individual variation" slider
(0 = every life identical, 1 = default, up to 2), and a "Toggle lives (one seed)" sheet showing 25 lives of
the open seed. A fresh life is picked on each visit unless the address has `&life=N`.

**Measured.** 108 individuals (6 plans, 6 seeds, 3 lives) stepped through growth in 1% steps: no errors,
no invalid geometry, largest stalk-tip move per step 0.085 units (no reshuffling).

**Agent's notes, to confirm or overrule:**
- Lives sheets for a bulb and a shrub read as one species with clearly different individuals: one or two
  stalks, different flower counts, different branching.
- Mature plants no longer match the ones rated in experiment 03 exactly, since every plant is now an
  individual. Variation 0 gives a uniform plant, close to but not identical with the old look.
- Some lives may lose their flower stalk entirely when the flower amount is nudged below the threshold.
- Checked on the desktop tier only.

**Verdict.** Pending Radim's review of the lives sheets.

**Fix (reported by Radim, seed 809247 life 87376): triangular fins under heart-leaved plants.** The
heart-shaped leaf base pulled the leaf margins back past the attachment point by a fixed amount, including
at the very base where the leaf has no width, which dragged out a thin tail behind every heart leaf. On
upright leaves (ball rosettes, broad-leaved bulbs) the tails pointed down and showed as fins under the
canopy. The pull-back is now scaled by the local leaf width. Check: the tail went from 0.275 of leaf
length to 0. Affects the heart leaf type only, on every plan.
