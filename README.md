# christmas-origami-room

A warm 3D Christmas website: tear-open greeting, then a real 3D room
(Three.js). Scrolling dollies the camera into the room and pans it across
the desk, inspecting each origami animal. Music directory and clay
modeling sections coming later.

Live: https://zorezing.github.io/christmas-origami-room/

## Run it
Open `index.html` via a local server (VS Code Live Server), or just use the live link.

## Files
- `index.html` — cover, loader, 3D stage, chapters
- `style.css` — tear cover, inspect card, chapters
- `script.js` — Three.js scene: room shell, fireplace, tree, window snow,
  GLB model loading, GSAP ScrollTrigger camera path, raycast inspect

## Libraries & free models
- Three.js + GLTFLoader, GSAP ScrollTrigger (CDN)
- Furniture GLBs (table, chairs, sofa, armchair, rug, lamps, bookcase):
  3DAssets.dev "Bedroom and Living Room Furniture" pack, CC0
- Origami GLBs (crane, fox, jumping frog, whale, boat):
  vinish.dev papercraft pack, CC BY 4.0 (credit in site footer)
- Later: Howler.js for the music directory

## Roadmap
- [x] Tear-open "Happy Christmas" cover
- [x] Real 3D warm room with free furniture models
- [x] Scroll camera: dolly in + pan over the desk, inspect origami
- [ ] Music directory section
- [ ] Clay modeling gallery section
