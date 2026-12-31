# closet

A personal 3D wardrobe. Clothes will be made from adjustable blanks, then layered on a mannequin with your measurements. Everything is generated in code, with no AI and no 3D model files.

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
| `src/body/generate.js` | Measurements in, meshes out |
| `src/worker.js` | Runs that off the main thread |
| `src/studio.js` | Camera, lights and progressive rendering |
| `src/mannequin.js` | Draws the body and the measuring tape |
| `src/main.js` | Controls, undo and saving |

## How clothes work

| File | Job |
| --- | --- |
| `src/garment/tee.js` | Flat-lay measurements to a tee that fits round the body |
| `src/garment/cloth.js` | Short cloth simulation, run once when you stop editing |
| `src/garment/meshops.js` | Clean edges, smoothing, cloth thickness |
| `src/garment/fabrics.js` | Fabric behaviour and generated knit and weave tiles |
| `src/garment/view.js` | Fabric surface, seams, stitching and ribbing |
| `src/shaper.js` | Quick shapes while dragging, settled ones after |

Lengths are centimetres: x to the mannequin's left, y up, z forward. Clothes use the same distance field to stay outside the body.

## Progress

- [x] Adjustable mannequin and studio
- [x] Tee, with fit controls and the first fabrics
- [ ] Jumper over tee, to test layering
- [ ] Trousers and tucking
- [ ] Open jacket
- [ ] More fabrics, logos, photo mode
- [ ] Saved items and the closet
