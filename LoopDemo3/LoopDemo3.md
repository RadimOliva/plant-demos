Make a new demo. Use LoopDemo2 as a base.

In this new demo:

Get rid of the triangle on the top - replace with single, plain light, no colours, no modifiers.
Above it a single info bar with the plant's maturity level, going from 0% to 100%.

One big button on the bottom right - styled as a transparent circle - for the light switch. This button will be activated by pressing and holding the button, on release light is turned off. In addition, the button will be positioned on a vertical slider. Button will sit by default on the slider's bottom position, holding the button and moving up the vertical slider increases the light intensity provided to the plant. 

Bottom middle is the pruning tool - same as demo2. Style as circle as well.

Remove the water feature entirely for now. Bottem left is empty for now, reserved for later.

Only one plant to start. Use the Yellow color base from demo2. Remove the color-reactive strain blending.

### New features to test: 

Intensity of the light changes the growing style. Maturity is fixed per second of light held.

What each intensity does in the screen.
All numbers here are starting guesses to tune, not tested values.

![[Pasted image 20261203193127.png]]

Each end is the right tool for some job: low to reach height or make a bare stretch of trunk, high to build a dense crown.

### Rules around it

- **Released means frozen.** No growth and no decay, so the player can stop and look.
- **Only new growth responds.** What has already grown is locked, so the plant becomes a bottom-to-top record of how the slider moved.
- **Maturity Budget drains per second held, at the same rate at any intensity.** That keeps intensity a pure shape choice. Start with about 60–90 seconds of total hold per plant.

### Feedback timing

Structural growth lags the input, so the plant needs a faster signal or the control will feel mushy.

- **Within about 150 ms:** leaves tilt toward the light and the growing tips brighten in proportion to intensity.
- **Within about half a second:** the next segment visibly reflects the current setting. Average intensity over that window so thumb jitter doesn't produce noisy growth.

- **Button position on release:** leave it where the player let go, so they can resume the same setting after checking their work.


The check for the demo is whether a tester can produce "tall and bare" and then "short and bushy" on request using only this slider. If they can, the control works.




