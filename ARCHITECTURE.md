# Architecture (blueprint mapping)
- §2 ADRs: Three WebGL2, vanilla modules (no React), hybrid IBL+dynamic lighting (no Cycles bake in V1 — documented deviation), rigid hinge panels, GSAP camera, explicit state machine.
- §6 Origami: canonical t (1 folded, 0 flat), sequential hinge windows, plain outside, CanvasTexture inner note on flat sheet.
- §7 Interaction: state.js machine, raycast pick proxies, drag threshold, double-click queue, keyboard list, Escape, reduced motion, mobile unfold button.
- §10 Budgets: initial proxy ~0.25MB; quality tiers DPR/bloom/shadow.

## v10 silhouette fix
Origami patterns redesigned profile-first: inscribed root polygon (all
vertices on sheet boundary) tracing ears/snout-or-beak/tail/leg outline
points; corner pockets fold behind the profile, feature flaps (ear/tail/
beak-area) protrude beyond the outline. Black folded-projection silhouette
proofs were rendered and iterated per animal before integration.
Note ink: inner material is now specular-free physical material so warm
scene specular/bloom no longer washes ink to pale gold. Camera steers back
to inspect orbit during refold.
