# What the opening costs at launch

Measured in headless Chrome at 412x900, reading `window.__ready` and watching the overlay leave:

| | time |
|---|---|
| app ready (the drawing surface is live behind the overlay) | **1.97 s** |
| overlay lifts | **5.53 s** |

So the opening holds a ready app behind it for about **3.5 seconds on every launch**. That is the price of the five
seconds he asked for, and it is the number to give him if he ever says the app feels slow to start. The 1.97 s figure
on its own reads as "the app starts in two seconds", which is true of the app and not of what he sees.

Two things keep the cost from being worse than it is:

- **A touch ends it at once**, from the first frame, and stops the chime with it. Anyone in a hurry pays nothing.
- **The app is not waiting on the animation.** `__bootDone` is called when the app is ready and the overlay holds only
  for the remainder of the five seconds; if the app were slower than five seconds the overlay would not add to it.

What would change the number, if he ever wants it changed: shortening `OSACAD_SPLASH_MS` (one constant), or letting the
overlay fade at, say, 2.5 s once the app is ready. Neither is done - five seconds is his instruction, not a measurement.
