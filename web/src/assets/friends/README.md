# Flock mode art

Drop your own pictures in here to replace flock mode's art. Anything you
leave out is drawn by the game. Save, and the game picks them up (in dev it
reloads by itself; on the server, after you push).

Pixel art can be saved at any whole-number size (1x, 2x, 4x, like Piskel's
export): it's shrunk back to one art pixel per pixel and drawn at the game's
scale (2 screen pixels per art pixel).

## The green (the field down the hill from the title)

The sheep walk about on the grass, which starts 30% of the way down: keep the
sky, the hills and anything tall above that.

| File | What it is |
|---|---|
| `meadow.png` | One picture of the whole scene, stretched to cover the screen (keep the middle interesting: the edges get cut off on phones) |
| `meadow-tile.png` | Or a tile that repeats across the screen (make its edges line up) |
| `meadow-night.png` | Optional: the meadow at night, for Stray rounds. Without it, the meadow is darkened. |

Use one of `meadow.png` or `meadow-tile.png`.

### Templates to draw over

`templates/` holds the green the game draws now, at 1 art pixel per pixel,
so you can paint over it:

| File | Size | What it is |
|---|---|---|
| `templates/meadow.png` | 640 x 400 | The meadow on a computer screen |
| `templates/meadow-night.png` | 640 x 400 | The same at night (Stray rounds) |
| `templates/meadow-phone.png` | 195 x 422 | The meadow on a phone (tall) |
| `templates/meadow-night-phone.png` | 195 x 422 | The phone meadow at night |

The game doesn't read `templates/`. When you're done, save your picture
straight into this folder as `meadow.png` (and `meadow-night.png` if you
draw a night one).

## The sheep and the wolf

Flock mode uses the same sprites as the daily and Unlimited:
`assets/sprites/sheep/` (idle, walking, sniff, eating) and
`assets/sprites/wolf/running/`. Each player's sheep is the sprite with its
light wool tinted to their colour, and they move just like the main game's
flock. Change those sprites and flock mode changes too.

To give flock mode its own sheep instead, put them here:

| File | What it is |
|---|---|
| `sheep/sheep.png` | One sheep, drawn **white**, tinted to each player's colour |
| `sheep/<colour>.png` | A sheep for one colour: `white`, `cream`, `grey`, `charcoal`, `pink`, `sky`, `mint`, `lilac`, `butter`, `peach`, `cocoa`, `berry` (a `.gif` keeps moving) |

The side-on countryside behind the other screens has its own folder:
`assets/scenery/` (see its README).
