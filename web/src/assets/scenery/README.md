# Your own background art

Drop PNGs in this folder and the meadow uses them instead of the art the game
paints itself. Anything you leave out stays as it is. Reload the page to see a
change.

## Hill layers

From back to front:

| File | What it is |
|---|---|
| `far-mountains.png` | the far, snowy mountain range |
| `near-mountains.png` | the green mountains in front of it |
| `far-hills.png` | the patchwork fields (the far sheep and the ruin stand on these) |
| `mid-hills.png` | the green hill (the near sheep and the line of jumping sheep stand on this) |
| `meadow.png` | the grass you play on, at the front |

How to draw them:

- **Height:** 220 pixels. Row 176 (counting the top row as 0) is where the
  meadow's grass starts. It always lands on the meadow line, whatever the
  screen size. On taller screens your bottom row is stretched down to fill.
- **Width:** anything. The picture repeats sideways to fill the screen, so make
  the left and right edges join up.
- **Sky:** leave it transparent. The sky, sun, moon, clouds and birds are drawn
  behind your layer. Sheep stand on the first solid pixel of each column.
- **Size:** you can save at 1x, or bigger (2x, 4x, like Piskel's export). It's
  shrunk back to one art pixel per pixel.

`templates/` has the game's current layers at 1x to paint over. Copy one up
into this folder (same file name) to use it.

## Hill sheep

The little sheep on the hills, drawn facing right:

```
hill-sheep/near/<breed>/look.png    standing
hill-sheep/near/<breed>/step.png    mid-step (it swaps with look as they walk)
hill-sheep/near/<breed>/graze.png   head down, eating
hill-sheep/far/<breed>/...          the same, smaller, on the far fields
```

`<breed>` is any folder name. Each folder is one kind of sheep, and the game
mixes them. A breed needs all three poses. Drawing `near` replaces all the near
sheep, and `far` all the far ones. The near sheep are about 11×6 pixels and the
far ones 6×4; the templates show the current ones.

The templates in `templates/hill-sheep/` aren't used until you copy them up to
`hill-sheep/` here.

## Castles and flowers

| Folder | What goes in it |
|---|---|
| `castles/` | Castles (PNG). Every picture in here is used, in turn, scattered at random over the far hills and the mid hills. They replace the old ruined abbey. |
| `flowers/` | Flowers (an animated GIF plays at its own speed; a PNG stands still). They replace everything the game grows by itself (scene/plants.js). `flowers/old/` isn't used: move a picture out of it to have it back. They're drawn at half the size of your picture on the meadow, and at a quarter on the mid hills, where there are fewer. |

Draw them facing the viewer, standing on their bottom row (that row sits on
the ground). Any file name works, and you can save at 1x, 2x or 4x.
