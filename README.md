# Call Home

A small bat falls out of its nest into a cave so dark it can't see anything.
The only way to see is to call out and watch the echo come back.

Made by Naman, Abhinav and Umair for **Hack Club Harvest 2026**. Theme: *Bounce Back*.

## Play

Open `index.html` in a browser, or play it on itch.io.

| | |
|---|---|
| Arrow keys / WASD | fly |
| Hold Space (or mouse) | call. Hold longer to call louder |
| Esc / P | pause, volume |
| R | back to last crystal |
| F | fullscreen |

## How it works

- Every call casts rays from the bat. Where they hit rock, the wall lights up, and each ray bounces once more off the surface.
- The cave is a tile map blended into a noisy density field, so walls come out rough and uneven instead of square.
- The Listeners hunt by sound. A call or a hard bump wakes any of them within earshot, and they go to where they last heard you.
- Each chapter hides one memory. You can't see it, but you can hear it humming. Find all four and the ending changes.
- The end screen draws your own map: every wall you heard, and the path you actually flew.
- All audio is synthesized at runtime with the Web Audio API: the call, an echo per direction timed to the distance of the nearest wall and panned left/right, cave reverb, the mother's call, the creatures, and the music. There are no image or sound files.

## Files

- `index.html`: page
- `game.js`: game, rendering, echo system
- `audio.js`: all sound and music
- `levels.js`: the four chapters
