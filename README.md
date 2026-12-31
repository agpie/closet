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

checks that a tape measure round the generated body reads the size you asked for.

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

Lengths are centimetres: x to the mannequin's left, y up, z forward. Clothes will use the same distance field to sit on the body.

## Progress

- [x] Adjustable mannequin and studio
- [ ] Tee, with fit controls and the first fabrics
- [ ] Jumper over tee, to test layering
- [ ] Trousers and tucking
- [ ] Open jacket
- [ ] More fabrics, logos, photo mode
- [ ] Saved items and the closet
