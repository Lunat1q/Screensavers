# Screensaver Studio

Full-screen animated backgrounds that run in the browser. Put one on a second monitor while you watch something or play a game, use it as a screensaver, or run the **Burn-in Fix** to clear ghosting on a display.

**[Open it: screen.maxpodolski.com](https://screen.maxpodolski.com/)**

No install, no build, no tracking. It's a static page (`index.html` + plain scripts in `js/`, one per animation) drawn on a single canvas.

![Screensaver Studio settings panel](screenshots/studio.jpeg)

## How to use

1. Open the page and pick an animation from the grid.
2. Tune it: the **Base Color** and the sliders under it update the background live.
3. Press **Start Screensaver** to go full screen. Click or press a key to bring the panel back for a moment, and press `Esc` to leave full screen.

Pressing `F11` on its own works too: the panel hides itself when the window goes full screen.

All settings are stored in the page URL, so you can bookmark a setup or send it to someone. For example: [Mesh, full color](https://screen.maxpodolski.com/?type=mesh&color=%23ffffff).

## Animations

| Group | Animation | What it is |
|---|---|---|
| Classic | **Solid** | One flat color. Handy as a bias light or a plain backdrop. |
| | **Bouncing** | Your own text bouncing around and changing color when it hits an edge, DVD-logo style. |
| | **Matrix Rain** | Falling columns of characters. |
| Particles | **Constellation** | Drifting dots linked by lines when they get close. |
| | **Flow Field** | Particles carried by a moving vector field. |
| | **Cosmic Warp** | Flying through a star field. |
| | **Fireworks** | Rockets bursting into peony, ring, willow, chrysanthemum, strobe and crackle shells, with air drag and glowing trails. |
| | **Galaxy** | A tilted spiral galaxy: stars orbit through density-wave arms with gas glow, dust lanes and young blue stars. |
| | **Attractor** | Thousands of particles tracing chaotic 3D attractors (Lorenz, Thomas, Aizawa, Halvorsen) with glowing trails. |
| Waves & Patterns | **Harmonograph** | A looping, rotating curve with trails. |
| | **Neon Waves** | Layered glowing sine waves. |
| | **Plasma** | Classic color plasma. |
| | **Aurora** | Northern lights curtains over a starry sky. |
| | **Mesh** | An animated Delaunay triangle mesh, with hotkeys (see below). |
| | **Ripples** | Raindrops on a night lake: a real wave simulation that bends the moon's reflection. |
| Fractals | **Julia Set** | A Julia set whose shape morphs over time. |
| | **Mandelbrot** | Zooms in and out of the Mandelbrot set. |
| | **Phoenix** | The Phoenix fractal with a slowly drifting view. |
| | **Silk** | A de Jong attractor rendered as glowing density, slowly morphing like smoke or fabric. |
| | **Mandelbulb** | The 3D Mandelbrot: a ray-marched fractal that slowly orbits while its power shifts and new buds grow. |
| Scenes | **Synthwave** | Outrun sunset: striped sun, neon floor and wireframe canyon flying past. |
| | **Cyber Tunnel** | Flying through a twisting tunnel of polygons. |
| | **Maze** | A maze carved cell by cell with glowing walls, then the longest route traced in gold to a treasure chest, with hotkeys (see below). |
| | **Lightning** | Forked bolts that re-strike and light up the storm clouds from inside, with rain and hills. |
| | **3D Pipes** | Shiny pipes growing and turning through a 3D grid, like the old Windows screensaver. |
| | **Black Hole** | A ray-traced black hole: gravity bends the accretion disk over the shadow and smears the stars behind it. |
| | **Nebula** | A slow flight through an emission nebula: hot stars embedded in filamentary gas blow cavities and light the walls, oxygen blue near them and hydrogen red further out, with dark dust lanes between. |
| | **Nebula II** | An endless flight through a chain of cavities blown by hot star clusters. The starlight lights the inner skins of the clouds, teal near the stars, red and sulphur further out, while the dust inside them stays dark, with pillars rising toward the stars and lit at their heads. Like Clouds, the gas and its lighting are baked into a volume ahead of the camera, so each frame only has to look them up. Natural or Hubble palette, and Auto resolution to keep it smooth on slower graphics. |
| | **Nebula III** | Fly through glowing clouds and dark dust lanes in Ember & Ice, Orchid or your own color. Nearby stars drift across the distant sky and stay sharp as auto resolution adjusts the gas detail. |
| | **Ocean** | Open sea at sunset or under a full moon: rolling swells that reflect the sky and carry a glitter path. |
| | **Clouds** | Volumetric clouds rendered by [Cloud Lab](https://github.com/lovisdotio/cloud-lab): fly through cumulus, storm towers, cirrus, lenticular stacks, mammatus, stratocumulus, a supercell or a sea of clouds, under seven lights. Each pass grows a new formation; Tour and Cycle step through them all. |
| | **Star** | A sun up close: boiling surface, drifting sunspots and a streaming corona. |
| Fun | **Win Update** | A fake "Working on updates" screen (see below). |
| Utility | **Burn-in Fix** | Pixel refresh patterns for image retention (see below). |

Most animations have their own sliders (speed, density, trail length, detail and so on), and most of them are tinted by the Base Color.

<table>
  <tr>
    <td><img src="screenshots/mesh.jpeg" alt="Mesh animation"></td>
    <td><img src="screenshots/synthwave.jpeg" alt="Synthwave animation"></td>
  </tr>
  <tr>
    <td align="center">Mesh</td>
    <td align="center">Synthwave</td>
  </tr>
  <tr>
    <td><img src="screenshots/julia.jpeg" alt="Julia Set animation"></td>
    <td><img src="screenshots/win11.jpeg" alt="Fake Windows update screen"></td>
  </tr>
  <tr>
    <td align="center">Julia Set</td>
    <td align="center">Win Update</td>
  </tr>
  <tr>
    <td><img src="screenshots/nebula2.jpeg" alt="Nebula II with red cloud walls around a teal star cluster"></td>
    <td><img src="screenshots/nebula3.jpeg" alt="Nebula III with blue and amber clouds crossing a star field"></td>
  </tr>
  <tr>
    <td align="center">Nebula II</td>
    <td align="center">Nebula III</td>
  </tr>
</table>

### Win Update

A full-screen imitation of the Windows 11 update screen: a spinner, "Working on updates N%" and an estimated time left. The percentage creeps up very slowly and stops at 98%, so it never finishes. Good for pranks or for looking busy. The only setting is the spinner speed.

### Burn-in Fix (Pixel Refresh)

Plays full-screen test patterns that make every pixel change. This helps clear temporary **image retention** (ghosting), for example after a static taskbar or game HUD stayed on screen for hours. It can't undo permanent burn-in, which is physical wear on OLED and plasma panels.

![Burn-in Fix settings](screenshots/burnin.jpeg)

| Setting | Options |
|---|---|
| Pattern | **Auto** (switches pattern every 3 minutes), Solid White, Color Cycle, Moving Bars, Noise |
| Cycle Speed | Slow, Medium. Fast only after you turn on *Allow Fast Flashing*. |
| Run For | 30 min, 1 h, 2 h, 4 h, 8 h, or until stopped |
| When Done | Go back to the previous animation, or show black and let the display sleep |
| Exit On | Any input, or the `Esc` key only (so a bumped mouse doesn't stop a long run) |
| Show Time Left | A small countdown that moves every 30 seconds so it can't burn in itself |

Safety: by default the screen changes at most 3 times per second, which is the WCAG 2.3.1 limit for flashing. Flashing patterns show a photosensitivity warning before they start, and the faster speed needs an extra opt-in with its own warning. While it runs, the page asks the browser to keep the screen awake.

It covers the monitor the window is on. For several monitors, open the page in a window on each one.

### Mesh hotkeys

Mesh started as a separate project, [Meshy](https://github.com/Lunat1q/Meshy), which is now archived. Its hotkeys work here while the animation is showing. Right-click the background or press `H` to open the controls panel, which lists every hotkey as a button you can click.

On phones and tablets, tap the mesh to open the same panel. Hold a button to repeat it (add points, speed, trail), and use **All settings** to get back to the full settings panel.

| Key | Action |
|---|---|
| `Space` / `Enter` | Add / remove points |
| `L` / `T` / `P` | Toggle lines / filled triangles / points |
| `R` / `G` / `B` | Toggle the red / green / blue channel |
| `1` / `2` / `3` | Gradient / random / animated circles colors |
| `A` | Pause or resume |
| `[` / `]` | Longer / shorter trail |
| `+` / `-` | Faster / slower points |
| `S` | Show point count and FPS |
| `H`, right-click or tap | Show or hide the controls panel |

For the original full-color look, set Base Color to white.

### Maze hotkeys

Maze comes from [MazeX](https://github.com/Lunat1q/MazeX), and its hotkeys work the same way as Mesh's: right-click, press `H` or tap the screen for the controls panel.

| Key | Action |
|---|---|
| `K` / `L` | Bigger / smaller cells (restarts the maze) |
| `+` / `-` | Faster / slower carving |
| `[` / `]` | Longer / shorter carver trail |
| `O` / `P` | Longer / shorter wall trail |
| `G` | Toggle glow (size and intensity are in the settings) |
| `A` | Pause or resume |
| `S` | Show size, length, progress and FPS |
| `H`, right-click or tap | Show or hide the controls panel |

For the original look, set Base Color to lime (`#00ff00`).

## Run it locally

Most modes run by opening `index.html` directly. Clouds, Nebula II and Nebula III need WebGL 2 and a local HTTP server to load their assets.

With Python installed, run `python -m http.server 8000 --bind 127.0.0.1` in the repo directory and open [Nebula II](http://127.0.0.1:8000/?type=nebula2) or [Nebula III](http://127.0.0.1:8000/?type=nebula3).

## Credits

The Mesh triangulation uses [Delaunator](https://github.com/mapbox/delaunator) by Mapbox (`delaunator.js`).

Clouds is rendered by [Cloud Lab](https://github.com/lovisdotio/cloud-lab) by Lovis Odin, MIT licensed. Its engine and flight routes are copied into `vendor/cloud-lab/` (with its license) from commit `ca81df1`, with two changes: the `.mjs` modules are renamed to `.js` so any static server sends them as JavaScript, and `index.js` and `trace.glsl` gain reprojected temporal accumulation for a moving camera (marked `Screensavers:`). Nebula II and Nebula III reuse Cloud Lab's noise volume (`cells.dat`).

## License

[MIT](LICENSE)
