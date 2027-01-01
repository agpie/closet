# closet

A personal 3D wardrobe. Make clothes from adjustable blanks, save them to a closet, and layer them on a mannequin with your measurements. Everything is generated in code, with no AI and no 3D model files.

## Run it

```sh
npm start
```

There is no build step. Three.js loads from a CDN, so the first run needs a connection.

```sh
npm test
```

checks that a tape measure round the generated body reads the size you asked for, and that settled cloth stays outside it.

## How the mannequin works

| File | Job |
| --- | --- |
| `src/body/field.js` | Shape primitives, blended together as a distance field |
| `src/body/body.js` | Anatomy and measurements. Adjusts the shape until each girth matches |
| `src/body/mesher.js` | Turns the field into a mesh |
| `src/body/pose.js` | Poses: bends the body and its clothes round the joints |
| `src/body/generate.js` | Measurements in, meshes out |
| `src/worker.js` | Runs that off the main thread |
| `src/studio.js` | Camera, lights and progressive rendering |
| `src/mannequin.js` | Draws the body and the measuring tape |
| `src/main.js` | Holds what is worn, and ties everything together |
| `src/rooms.js` | Moves the camera and panels between the rail, the mannequin and the editor |
| `src/controls.js` | Sliders, buttons and folding sections |

## How clothes work

| File | Job |
| --- | --- |
| `src/garment/specs.js` | What each garment can be: measurements, fits, necklines, fabrics |
| `src/garment/top.js` | Flat-lay measurements to a tee, shirt, jumper or jacket |
| `src/garment/hood.js` | Hoods and folded collars, sewn on once everything has settled |
| `src/garment/bottom.js` | Flat-lay measurements to trousers |
| `src/garment/order.js` | What goes under what, including tucking in |
| `src/garment/layers.js` | Presses layers together, hides covered parts, adds collars, belt loops and buttons |
| `src/garment/rings.js` | Reads the body as rings that cloth is fitted round |
| `src/garment/cloth.js` | Short cloth simulation, run once when you stop editing |
| `src/garment/meshops.js` | Clean edges, smoothing, cloth thickness |
| `src/garment/fabrics.js` | Fabric behaviour and generated knit and weave tiles |
| `src/garment/view.js` | Fabric surface, seams, stitching and ribbing |
| `src/garment/graphics.js` | Where logos and prints go |
| `src/images.js` | Pictures you add, kept in this browser |
| `src/photo.js` | Photo mode |
| `src/shaper.js` | Quick shapes while dragging, settled ones after |

## How the closet works

| File | Job |
| --- | --- |
| `src/rail.js` | The clothes rail and its hangers |
| `src/garment/hang.js` | Simplified shapes for clothes on hangers |
| `src/editor.js` | Making and changing clothes, step by step |
| `src/reference.js` | The photo beside the model: pick a colour, cut out a logo |
| `src/closet.js` | Saved clothes and outfits, each item's details page, thumbnails, backups |
| `src/garment/types.js` | Types of clothing, their categories and starting shapes |
| `src/garment/item.js` | One garment's settings, name, price and wears |
| `src/shuffle.js` | Chooses outfits: moods, locks, which colours go together |
| `src/lookbook.js` | Outfits you like, and their studio pictures |
| `src/palettes.js` | The palette designer |
| `src/colours.js` | Names colours, for naming and filtering |
| `src/db.js` | Storage in this browser |
| `src/files.js` | Saves files to your computer |

A saved item is only its settings, so a backup is a small JSON file plus any pictures you added.

## Notes

Layers are built from the inside out: cloth sits at its own size, or just outside whatever is beneath it. Then each inner layer is pressed flat under the one above, and its hidden parts are removed.

Lengths are centimetres: x to the mannequin's left, y up, z forward. Clothes use the same distance field to stay outside the body.

## Progress

- [x] Adjustable mannequin and studio
- [x] Tee, with fit controls and the first fabrics
- [x] Jumper over tee, to test layering
- [x] Trousers and tucking
- [x] Open jacket
- [x] More fabrics, logos, photo mode
- [x] Saved items and the closet
- [x] One scene: a mannequin and a rail, with panels that open from them

Smaller improvements to come back to are in [LATER.md](LATER.md).
