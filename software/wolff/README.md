# Wolff

The lightest shape that holds. Load a part, tap where it is held and where it is loaded, say how sturdy it should be, and Wolff carves the shape, grades the walls and the infill, and writes the print file. It runs entirely in the browser: the part never leaves your computer.

*Ottimizzazione topologica e infill dosato sui carichi, nel browser. Interfaccia in inglese e in italiano.*

The name comes from Julius Wolff, who described in 1892 how bone grows where it is loaded and withdraws where it is not.

## What it does

1. **Shape.** Topology optimisation of the whole part, inside the original or in the space around it. Body, wall thickness and infill density are optimised together, because a branch full of light infill is not worth the same as a solid one. The supports the shape would need count as weight too, so there are as few as pay off. You can also rule them out, or ignore them. Carving stops where the part would become too weak or too thin to print well, see *How sturdy* below.
2. **Surface.** The result is rounded to what the nozzle can follow: no teeth, no slivers, fillets where branches meet, narrow slits closed, original faces in place. A workshop refines it further: sliders for the whole part, the thinnest branch included, a brush that smooths, adds or removes in single spots, undo, and maps of thickness and overhangs. Slender branches never wear through, whatever the settings. The edited part is graded and checked again.
3. **Infill.** Density and wall thickness are graded voxel by voxel with exact gradients, for every load at once.
4. **Check.** The finished body is simulated again on a finer grid, and weak spots get material exactly there. Buckling, fatigue and loads that lean from the drawn direction are measured too. A part that cannot hold the load even when printed solid is refused at once, with what would help.
5. **Keep and compare.** Every finished version is saved by itself and can be renamed, reopened, refined and exported later. Put any of them next to each other, also from different parts: a table with the best value of each line, the parts turning together, or two in the same place with a curtain between them.
6. **Files.** A `.wolff` project to reopen or send, G-code with supports, 3MF with density zones, STL and 3MF of the new shape, DXF and JSON curves for Rhino and Grasshopper, solid lattices for powder and resin, VTI fields for ParaView, and a report.

Faces and holes you select, and every other hole, stay where you drew them; only their edges are rounded.

Fourteen ready-made parts have their sizes on sliders, with holds and loads already in place: wall bracket, shelf support, lever, bell crank, connecting rod, hook, handle, pipe support, drone arm, beam, foot, and three joints for tubes that grow like branches and bones.

| Infill | Filament | Powder, resin |
|---|---|---|
| Gyroid, Diamond, Schwarz P, I-WP, Neovius, Fischer-Koch S, Lidinoid | yes | yes |
| Spinodal | yes | yes |
| Differential growth | yes | yes |
| Principal stress lines | yes | no |
| Closed-cell Voronoi | yes | no |
| BCC, octet, Kelvin struts | no | yes |

## How sturdy

| | Holds | Load may lean by | Thinnest branch, on a 100 × 100 mm part |
|---|---|---|---|
| Extreme | 1.5 times the load | 8° | 3.5 mm |
| Light | 2 times | 8° | 4.5 mm |
| **Sturdy** (default) | 3 times | 15° | 7 mm |
| Extra sturdy | 4 times | 15° | 10 mm |

A shape carved for one exact direction is surprisingly weak in all others: with version 2.1 a load leaning by 20 degrees took the safety factor of the bracket from 2 to 0.85, and that of the connecting rod to 0.26. Now the leaning load is part of the optimisation itself.

**Extreme** is for the least weight: drones, competitions, parts you can test and replace. The margin is thin, walls start from two lines instead of three, infill from 10 % instead of 15 %, and the search tries more layouts, starting from much emptier ones, and compares them as real bodies before it goes on. Dead ends are cut off, and branches that would bend sideways before they break get thicker. Because the shape can only shrink as far as the material allows, the page also names the strongest filament your printer can melt and what it is worth against the one you chose. Print one and load it before you trust it, and never use it where a failure could hurt somebody.

Every number can be changed one by one in the advanced settings.

## How much time

| | For | Time on a laptop, estimated |
|---|---|---|
| **Fast** (default on a phone) | the phone, a first idea | under a minute |
| **Balanced** (default on a computer) | a part you will print | about 5 minutes |
| Maximum | the last few percent | about 15 minutes |

Fast works on a lighter model with fewer, larger steps, and keeps the final check on a fine one. On the fourteen examples below it took 23 % of the time of Balanced. Half of the parts came out within 3 % of its weight; the worst, the branch joint, weighs 15 % more. Checked again on the grid that Balanced uses, the safety factor was the one shown within 6 % for eleven parts, 7 to 8 % lower for the bracket and the connecting rod, and 14 % lower for the foot. With *Extreme* it takes two to three times as long and stops a little before the limit.

The result appears as soon as it is known; the lines to print are drawn right after. While something is computed the page keeps the screen on, where the browser allows it, because a phone that goes to sleep stops the work. The page learns from every run how fast the device is, and corrects its estimates.

## Results on the built-in examples

PLA with the values of Bambu Lab's data sheet, gyroid, "Sturdy" (3 times the load, also when it leans), "Balanced" precision, as few supports as possible. The standard print is the lighter of two: same part with more uniform infill, or with more walls, until it is as strong.

| Part | Solid | Standard print | Your shape, graded infill | New shape, graded infill | Supports | Safety factor, load leaning 20° | Saved against standard |
|---|---|---|---|---|---|---|---|
| Wall bracket, 1500 N | 209.7 g | 91.7 g | 65.8 g | **60.1 g** | 0 g | 2.7 | 34 % |
| Shelf support, 1000 N | 298.0 g | 87.4 g | 87.7 g | **61.4 g** | 0.3 g | 2.7 | 30 % |
| Lever, 150 N | 68.4 g | 35.1 g | 28.3 g | **25.8 g** | 0 g | 2.9 | 26 % |
| Bell crank, 250 N and 330 N | 112.6 g | 51.1 g | 40.7 g | **31.8 g** | 0 g | 2.7 | 38 % |
| Connecting rod, 450 N and 300 N | 117.6 g | 52.2 g | 44.9 g | **42.5 g** | 0 g | 2.5 | 19 % |
| Hook, 150 N | 77.2 g | 31.6 g | 29.5 g | **18.6 g** | 0 g | 2.6 | 41 % |
| Handle, 400 N | 75.9 g | 30.4 g | 30.5 g | **23.7 g** | 0 g | 3.1 | 22 % |
| Pipe support, 900 N and 350 N | 148.8 g | 50.7 g | 51.0 g | **40.1 g** | 0.6 g | 2.6 | 21 % |
| Drone arm, 48 N and 32 N | 103.3 g | 39.2 g | 39.1 g | **26.9 g** | 0 g | 3.1 | 31 % |
| Beam, 80 N | 59.5 g | 27.6 g | 22.7 g | **21.8 g** | 0.2 g | 3.0 | 21 % |
| Foot, 6000 N in compression | 121.2 g | 83.7 g | **74.9 g** | shape kept | 0 g | 2.5 | 11 % |
| Branch joint, 4 × 500 N | 389.0 g | 105.3 g | 105.5 g | **73.0 g** | 4.2 g | 2.7 | 31 % |
| Space-frame node, 5 × 280 N | 471.9 g | 277.3 g | 143.6 g | **103.0 g** | 15.0 g | 2.7 | 63 % |
| Corner joint, two situations | 258.1 g | 74.6 g | 75.1 g | **48.9 g** | 10.7 g | 3.0 | 34 % |

Version 2.2.0, with the faces and loads the page itself proposes, run in Node: 3 to 6 minutes each for most parts, with two of them side by side on two cloud cores. Rounding differs a little from one browser to the next, and the search can then settle on a slightly different shape and weight. For the foot, a plain column in compression, carving brings nothing, so Wolff keeps the original shape and grades its infill. All weights are calculated, not weighed. The two columns in the middle come from the quick comparison on the coarser grid and err on the light side: chosen as a version of its own (*As it is*) and checked on the finer grid, the bracket in its original shape weighs 73.3 g. The real saving is therefore a little larger than the last column says.

Version 2.3.0 was checked on four of them: hook and lever come out the same, the foot at 73.4 g and the bracket at 58.0 g.

Parts are heavier than in the table of version 2.1.2, on purpose: that one designed for the exact direction of the load alone, with branches down to 4 mm. Its bracket weighed 44 g instead of 60 g, but lost about a third of its safety factor as soon as the load leaned by 10 degrees.

### At the limit

The same parts at the *Extreme* level (1.5 times the load) in PPA-CF, against the *Sturdy* ones in PLA above. Both the margin and the material change, so this is how far the weight can go, not a like-for-like comparison.

| Part | Sturdy, PLA | Extreme, PPA-CF | Supports | Safety factor | Load leaning 20° | Less weight |
|---|---|---|---|---|---|---|
| Wall bracket, 1500 N | 60.1 g | **21.8 g** | 0.8 g | 1.6 | 1.3 | 64 % |
| Shelf support, 1000 N | 61.4 g | **38.8 g** | 0.3 g | 4.3 | 3.1 | 37 % |
| Lever, 150 N | 25.8 g | **8.5 g** | 0.8 g | 1.5 | 0.9 | 67 % |
| Bell crank, 250 N and 330 N | 31.8 g | **12.0 g** | 0.2 g | 1.5 | 1.1 | 62 % |
| Connecting rod, 450 N and 300 N | 42.5 g | **14.2 g** | 1.9 g | 1.7 | 0.8 | 67 % |
| Hook, 150 N | 18.6 g | **8.9 g** | 0.2 g | 1.5 | 0.9 | 52 % |
| Handle, 400 N | 23.7 g | **15.0 g** | 0.5 g | 4.1 | 4.4 | 37 % |
| Pipe support, 900 N and 350 N | 40.1 g | **22.4 g** | 1.3 g | 3.3 | 1.8 | 44 % |
| Drone arm, 48 N and 32 N | 26.9 g | **13.7 g** | 1.3 g | 1.6 | 1.6 | 49 % |
| Beam, 80 N | 21.8 g | **6.8 g** | 1.0 g | 1.5 | 1.2 | 69 % |
| Foot, 6000 N in compression | 74.9 g | **25.1 g** | 0.2 g | 1.5 | 1.2 | 66 % |
| Branch joint, 4 × 500 N | 73.0 g | **44.5 g** | 2.5 g | 1.5 | 1.0 | 39 % |
| Space-frame node, 5 × 280 N | 103.0 g | **57.2 g** | 14.0 g | 1.8 | 1.2 | 44 % |
| Corner joint, two situations | 48.9 g | **27.8 g** | 11.1 g | 1.5 | 1.3 | 43 % |

Version 2.3.0, "Balanced" precision, 6 to 29 minutes each under the same conditions. In PLA the Extreme level takes the bracket to 30.3 g, the lever to 13.2 g, the hook to 11.2 g and the beam to 10.2 g, between 40 and 53 % less than Sturdy. "Maximum" precision tries one more layout and took the bracket to 20.7 g, but did not help the hook or the lever.

Where the safety factor stays far above 1.5 (shelf, handle, pipe support), walls, infill and branches are already as thin as they can be printed, and a weaker, lighter material would do. Where the last but one column falls below 1 (lever, rod, hook), a load leaning by 20 degrees would break the part: the app says so next to the result.

## Run it

There is no build step. Serve the folder and open `index.html`:

```sh
python3 -m http.server 8000
```

Saved versions live in the browser's own storage (IndexedDB). They hold the design, not the triangles, so one takes some tens of kilobytes and comes back exactly as it was. When the page runs as a Claude artifact it also keeps a copy in the private space of the person who uses it, which makes it available on other devices; `src/library.js` is the only file that knows about this.

Tests need Node 20 or later:

```sh
node test/run.js        # physics, gradients, geometry and files, about 15 minutes
node test/resolved.mjs  # the calculation against the real lattice geometry, needs 2 GB of memory
```

To change the solver, edit `engine/fem.c` or `engine/geo.c` and run `sh engine/build.sh` (clang and wasm-ld). It regenerates the `src/*-wasm.js` files. `node tools/bake-demo.mjs` records the opening scene again, `tools/bake-thumbs.py` the pictures of the ready-made parts.

## How accurate it is

| Check | Result |
|---|---|
| Cantilever deflection against Timoshenko theory | within 1 % |
| Column buckling against Euler | within 0.3 % |
| Gradients of strength, mass and supports against finite differences | relative error under 0.4 % |
| Finished parts against direct simulation of every lattice wall | movement within 3 %, weight 1 to 3 % higher, safety factor 4 to 7 % lower |
| Same design on the finer grid of the check | safety factor between 9 % lower and 1 % higher; the lower one is reported |
| Mass of the toolpath against the calculated mass | within 5 % |

These compare calculations with calculations. **No printed part has been tested yet.** Results from physical tests are the most useful contribution you can make.

See [docs/method.md](docs/method.md) for the method, its assumptions and its limits.

## Printers

The Print step knows 25 machines: size, temperatures, chamber, speeds. It sets line width and layer height from the nozzle, warns when part, material and machine do not match, and estimates print time.

Bambu Lab machines need a reference file for G-code: slice anything with your own printer and filament, export it, and load it in the result page. Wolff keeps your start and end sequences, moves the bed-levelling area and the final Z moves to fit the new part, and replaces the toolpath. The same works for any printer sliced with OrcaSlicer or PrusaSlicer. MK4S, MK3S+, MINI+ and Marlin machines such as the Ender 3 also have a built-in sequence.

The G-code has been checked by parsing it, not on a machine. Look at it in your slicer's preview and watch the first layers.

## Code map

| Path | Role |
|---|---|
| `engine/fem.c` | Multigrid finite-element core, WebAssembly with SIMD |
| `src/study.js` | Voxels, loads, supports, stresses, safety factor |
| `src/topology.js`, `src/coupled.js`, `src/mma.js` | Shape: density topology optimisation, then body, walls and infill together |
| `src/optimize.js`, `src/grade.js`, `src/failure.js` | Grading of infill and walls inside a given shape |
| `src/surface.js`, `src/shape.js` | From densities to a closed body that keeps the original faces |
| `engine/geo.c`, `src/finish.js` | Finished surface on a distance field: smoothing, rounding, fillets, brush, mesh |
| `src/supports.js` | Supports as few as the slices allow |
| `src/models.js` | Ready-made parts with sizes on sliders |
| `src/materials.js`, `src/printers.js` | 27 materials with their sources, 25 machines |
| `src/pipeline.js`, `src/runs.js` | The whole job, in a worker or in Node, and several of them at once |
| `src/crew.js`, `src/solve-worker.js` | Helper threads: load cases solved side by side |
| `src/patterns/`, `src/laws.js` | Pattern generators and their mechanical laws |
| `src/toolpath.js`, `src/gcode.js`, `src/threemf.js`, `src/curves.js`, `src/solidify.js` | Print files |
| `src/library.js`, `src/box.js` | Saved versions and project files |
| `src/versions.js`, `src/editor.js` | Reopening and comparing versions; the surface workshop |
| `src/app.js`, `src/core.js`, `src/select.js`, `src/i18n.js` | The rest of the interface |
| `src/viewer.js`, `src/flow.js`, `src/flow-worker.js` | 3D stage; the shape that changes without jumping while it is optimised, drawn in its own thread |
| `tools/` | Homogenisation of the unit cells, recording of the opening scene |

## Work it builds on

Methods re-implemented from papers, no code taken:

- Wu, Clausen, Sigmund 2017, [minimum compliance topology optimization of shell-infill composites](https://doi.org/10.1016/j.cma.2017.08.018), and Clausen, Aage, Sigmund 2015, for skin and infill in one problem
- Langelaar 2016, [layer-by-layer filter for self-supporting parts](https://doi.org/10.1016/j.addma.2016.06.010)
- Svanberg 1987, method of moving asymptotes
- Bean, Lopez-Anido, Vel 2022, for the gyroid law used as a check

Projects worth knowing: [Strecs3D](https://github.com/tomohiron907/Strecs3D) gives a part slicer density zones from its stress, [SGLDBench](https://arxiv.org/abs/2501.03068) compares stress-guided lightweight designs.

## Licence

MIT. Bundled libraries keep their own licences: three.js, fflate (MIT), earcut (ISC), clipper-lib (Boost), manifold-3d (Apache 2.0), occt-import-js (LGPL 2.1, loaded as a separate file).
