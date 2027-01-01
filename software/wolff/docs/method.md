# Method

## Simulation

The part becomes a grid of cubic voxels. Partly filled voxels keep their exact volume fraction, so mass and bending stiffness do not jump with the grid. Elements are 8-node cubes with incompatible bending modes. The linear system is solved by conjugate gradients with a Galerkin geometric multigrid preconditioner, which needs 10 to 30 iterations at any resolution. On two cloud cores 300 000 voxels take about two seconds per load.

Each voxel holds a share of solid skin and a share of infill. The infill is an equivalent material whose stiffness depends on density and, for stress lines, on direction.

## Infill properties

`tools/homogenize.py` computes periodic unit cells of every family at six densities from 8 to 60 %. Six unit strains give the full stiffness matrix.

The gyroid is compared with Bean, Lopez-Anido and Vel, *Applied Sciences* 12 (2022) 2180. The difference is at most 1.1 % of the solid modulus. At 8 % density that is a third of the infill's own modulus, on the safe side: the published fit describes printed beads, this model a sheet of constant thickness.

The I-WP, Neovius, Fischer-Koch S and Lidinoid sheets come from the same computation. Fischer-Koch S is nearly isotropic, like the gyroid. Neovius is the stiffest and strongest sheet along its own axes and the weakest across the diagonals, so it only pays off when the load runs along X, Y or Z.

Strength uses a p-norm of the local von Mises stress. The exponent is the only fitted number (p = 12, the top of the range tried). It was chosen on the gyroid, using the finding by the same group (*Progress in Additive Manufacturing*, 2025) that the yield ratio follows almost the same curve as the modulus ratio. The other families use the same exponent without separate experimental validation.

Buckling of the infill walls uses the critical stress of one periodic cell, reduced by 40 % for imperfections. Stress lines use a generic law instead of a computed one.

## Shape

**Starting layouts.** Classic density topology optimisation (SIMP, exponent 3, density filter, projection) lowers the volume step by step. The layouts at several volumes become starting points. Faces that hold or carry load, and all holes, keep a solid pad.

**Body, walls and infill together.** From each start, three fields change at once: is there a part here, how thick is the wall, how dense is the infill. Where the wall runs is found from the depth under the surface of the smoothed body, after the coating approach of Clausen, Aage and Sigmund (2015) and of Wu, Clausen and Sigmund (2017), here with a thickness that varies from place to place. The objective is the printed mass. The constraints are the failure index of wall and infill over every load (p-norm, exponent 10) and a limit on lost stiffness. Gradients are exact adjoints, updates use the method of moving asymptotes.

A plain topology optimisation followed by infill was tried first. On a slender beam it came out heavier than grading the infill alone, which is why the three are optimised together.

**Supports.** There are three choices.

- *As few as possible* (default). The volume of supports is computed column by column from the density and enters the objective with its own exact gradient: a cubic millimetre of support costs 60 % of a cubic millimetre of part. The starting layouts are self-supporting, so supports appear only where they save more than they cost.
- *None*. The layer-by-layer filter of Langelaar (2016) lets each voxel be only as dense as the five voxels under it. Tips that would start in mid-air close to the plate get a small foot.
- *Any*. Only the weight of the part counts.

Faces of the original that already hang stay as drawn and get supports in every case. The supports in the G-code are planned from the slices: slopes over 40 degrees from the plate and bridges under 6 mm need nothing, the rest gets columns that taper towards the plate, with a dense roof one layer short of the part.

**When it stops.** Taking material away goes on only as long as the part still holds the load times the safety factor, from the drawn direction and from the directions around it (see *Leaning loads*). Branches also have a least thickness: enough for the walls on both sides with infill between them, and more on larger parts. *Extreme* takes 3 % of the size of the part, but at least 7 line widths and never less than two walls on each side with infill between them, *Light* 4.5 % of the size of the part (square root of its two largest sides multiplied), *Sturdy* 7 %, *Extra sturdy* 10 %. Openings narrower than 90 % of a branch are closed, because they save little and print badly. If even the untouched part cannot hold the load, the search does not start at all: the app says how much the part can take and what would help.

**Real bodies.** Density turns into a closed surface that can be printed (next section). Half-present material can vanish in this step. Each candidate is therefore judged by the strength of its real body, sharpened, and judged again. The best real body wins. *Extreme* carries several layouts this far, starting from 45, 30 and 20 % of the volume, and chooses by the weight each real body would have after its weak spots are mended. Branches that lead nowhere are then cut off: small groups of voxels that use less than 10 % of their strength and are tied to the rest by less than 45 % of their surface. Pads that carry their own load but touch nothing are joined to the rest, so the part comes out in one piece. If the original shape with graded infill is lighter, you get that one, and the app says so.

**Fast.** The same steps on 11 000 voxels for the shape and 26 000 for walls and infill, one starting layout, about half the iterations. The design is sharpened before its first real body, so there is one body less to make, and surfaces are finished on a grid of 0.65 mm. The final check is the part that must not shrink: on 30 000 voxels it read safety factors up to 31 % too high, so it runs on 100 000, with larger corrections per round, and stops at 95.5 % of the factor asked for. The factor shown is the one measured. *Extreme* starts from 16 000 voxels and gets a second, emptier layout when the first one breaks.

## Finished surface

Everything happens on a signed distance field, on a grid as fine as the line width.

1. The design is smoothed with its volume kept. How far a surface may be worn down depends on the local thickness: up to a third of the smoothing width where the design is thick, about a quarter of the half thickness in a slender branch. The middle of a branch is found where the distance to the surface stops growing in every direction. Material behind holds and loads hardly moves.
2. Brush strokes are applied in the order they were made. *Smooth* blends towards a smoothed copy, *Add* and *Remove* move the surface by a few tenths of a millimetre per touch. Added material may stick out of the original part, but not under the plate.
3. The result is intersected with the original part, with a soft blend where new surfaces meet original faces.
4. Outer edges are rounded by an opening with a radius of 1.8 line widths or 3 layers, whichever is larger. This removes teeth and ridges too thin for the nozzle. Thin walls that carry load are thickened to a printable width instead. Larger radii, set in the workshop, come from a smoothed field that only takes material away, so walls thinner than the radius survive.
5. Inner corners get a fillet of 1.6 times the radius above or 45 % of the branch thickness, whichever is larger. Openings too narrow to be worth it close. Then branches, walls and necks thinner than 85 % of the thickness asked for are filled up to it along their middle. Gaps narrower than a larger fillet stay open. The weight taken away by the rounding is given back evenly.
6. With strong settings, the inner part of every slender branch is put back at the end, so several effects together cannot break the part.
7. A light smoothing half a millimetre wide removes the marks of the grid.
8. Needles go: slender leftovers that touch the part at one end only and carry neither a hold nor a load. Struts, which touch at both ends, and ribs stay, and so does whatever was added with the brush.
9. Dual marching cubes and a projection onto the original faces make the mesh: closed, without slivers, original faces exactly in place up to their rounded edges.

After *Apply and check* walls and infill are graded again inside the edited body, and strength is measured again. *Download this surface now* skips that step, so its strength is unknown.

The maps in the workshop are measured on the preview, which is coarser than the final mesh. Thickness is the distance through the material, against the surface normal. Overhangs are surfaces that lean more than 45 degrees and do not lie on the plate.

## Saved versions

A saved version holds the original part with its selections, the density of the shape in 255 steps, the finish with its brush strokes, and the wall and infill of every voxel. Body, stresses and toolpath are worked out again from these when the version is opened, in the same order as the first time. The design is rounded to the same 255 steps before its final check, so what comes back is what was checked, down to the same G-code in the same browser.

## Grading

Inside the finished body, the density of every infill voxel and the wall at every surface voxel are the unknowns, with the same exact gradients. Walls are then rounded to whole beads. The design moves to a finer grid, and each spot found weak there gets more infill or one more bead. Where walls and infill reach their limit, the body itself gets more section around that point and the inside is graded again, as long as the weight keeps going down. The same happens when the check on the finer grid stalls just short of the goal: a little section right at the last weak spots costs much less than stiffening the whole part.

Slender branches of a strong material bend sideways long before they break. For *Extreme*, and for materials whose strength is more than 2 % of their stiffness, the smallest buckling factor of the finished part is computed too. While it is below the safety factor, the branches that bend most in that mode get thicker.

## Differential growth

A closed curve starts as the outline of a random tree that favours the main stress direction. It then lengthens by buckling wherever there is room, and strands repel each other at a distance set by the local density. A curve that never touches itself has almost no stiffness in the plane, so neighbouring strands are pulled into contact at regular spots. Each layer starts from the one below and moves by at most 38 % of a bead.

The result is very stiff along Z and soft in the plane. The model says so, and the pattern ranking reflects it.

## Safety factor

Skin: the larger of von Mises stress over strength, and stress across layers over layer strength. Infill: a quadratic criterion with separate strengths along X, Z and in shear, plus wall buckling.

Stresses are averaged within a radius of 2.4 mm before they are read. Printed PLA does not feel narrower peaks either: Ahmed and Susmel (2018) measured a critical distance of 4.6 mm, so the smaller radius is on the safe side. Voxels within about 2.5 mm of supports and loads are excluded, and so is the rim of flat faces that are held rigidly, 4.5 mm or three quarters of a branch wide, whichever is more: a perfectly rigid support creates an endless peak there that no real one has. The most stressed 0.2 % of the volume is left out as well, but never more than a fifth of a branch thickness cubed, so that a weak branch cannot hide in it. **Real peaks at sharp notches and around holes used as supports are therefore not captured.**

Fatigue lowers the allowed stress with an S-N curve. PLA uses the reference curve of Ezeh and Susmel (2018): 10 % of tensile strength at 2 million cycles, slope 5.5. PA12 uses 17 % (*Polymers* 18 (2026) 302). The other materials reuse the PLA curve as an assumption.

**Leaning loads.** No real load comes exactly from the drawn direction, and a shape carved for a single direction is surprisingly weak in the others. Every force is therefore solved together with two sideways forces, and the part has to hold in the four combinations of the drawn load with 26 % of it from either side (14 % with *Light* and *Extreme*). That covers 10 degrees in every direction and 15 degrees along the two sideways ones, half as much with *Light* and *Extreme*. Since solutions add up, four situations cost three solutions. The rule can be switched off in the advanced settings. Every result is then evaluated with the force tilted by 10 and 20 degrees in eight directions.

## Materials

Filament values come from the makers' data sheets for printed bars: Bambu Lab for most of them, Prusament for PEI, Ensinger for PEEK, Roboze for PEEK with carbon fibre (its density from 3DXTech). HP and Formlabs cover powder and resin, a few common ones use the usual range. Data sheets measure bars printed slowly and warm, so across the layers never more than 70 % of the strength along them is used. PA6-CF loses more than a third of its strength in humid air: the humid values are the ones used. All values can be edited in the app.

The page names the strongest filament a printer can melt by strength for its weight, the geometric mean of strength along and across the layers divided by density. Against PLA that gives 1.5 for PETG-CF, 2.4 for PAHT-CF, PEI and PEEK, and 3.0 for PPA-CF. The weight saved is smaller than that number suggests, because walls, infill and branches cannot get thinner than the nozzle allows.

## Not included

Creep, temperature, moisture, impact, large deformations, contact, residual stress and print defects. Material values are indicative. TPU is treated as linear, which holds only for small strains.

This is a design aid. It does not replace testing printed parts, or a qualified engineer where people or property are at risk.

## Validation against the real geometry

`test/resolved.mjs` designs a part, builds the solid that would be printed in powder with every lattice wall, and simulates that geometry directly.

| Part | Pattern | Design | Mass, real over calculated | Movement, real over calculated | Safety factor, calculated | Safety factor, real geometry |
|---|---|---|---|---|---|---|
| lever | gyroid | original shape | 1.01 | 0.99 | 2.99 | 2.79 |
| lever | gyroid | new shape | 1.03 | 1.01 | 2.98 | 2.84 |
| hook | gyroid | new shape | 1.03 | 0.97 | 2.98 | 2.81 |
| beam | diamond | new shape | 1.03 | 0.98 | 2.99 | 2.87 |

About 780 000 voxels of 0.3 mm. The real geometry is 4 to 7 % less safe than calculated: keep that margin in mind when you choose the safety factor. The same reading of the safety factor is used on both sides, so it shares the exclusions listed above.

Earlier runs on uniform infill, about 490 000 voxels, real over model:

| Part | Pattern | Mass | Stiffness | Safety factor, model | First yield, real geometry |
|---|---|---|---|---|---|
| beam | gyroid | 1.01 | 1.07 | 2.39 | 2.52 |
| beam | schwarz | 1.01 | 1.07 | 2.30 | 2.32 |
| beam | diamond | 1.01 | 1.06 | 2.45 | 2.57 |
| beam | octet | 0.96 | 1.04 | 2.28 | 2.35 |
| beam | growth | 0.99 | 1.17 | 2.18 | 2.08 |
