// Fights the well-known LLM tendency to default to "one shape pulsing in the exact center" when
// generating visual code, no matter how many times the system prompt says "be varied" — telling a
// model to be more creative rarely shifts its actual output distribution. Picking the layout
// choice for it, per generation, does.
//
// Deliberately does NOT try to detect whether the user's own prompt already implies a layout —
// matching that against arbitrary phrasing in any language is exactly the kind of judgment call
// an LLM is good at and a keyword list is not. Instead the conditional lives inside the hint text
// itself, resolved by the same model that reads the user's prompt in the same call.
const COMPOSITION_STRATEGIES = [
  'Distribute elements across the entire frame — corners, edges, and center all in use, not concentrated in one spot.',
  'Anchor the composition to one edge or corner of the frame, leaving the rest of the canvas more open.',
  'Give the composition a clear off-center focal point (e.g. a rule-of-thirds position), not centered at width/2, height/2.',
  'Arrange elements in a repeating grid or tiled pattern spanning the frame.',
  'Have the composition flow or radiate from one edge/corner toward the opposite side, rather than emanating from the middle.',
];

/** Only for fresh generation — never for refine, which is anchored to adjusting existing code per
 * specific feedback, where an unrelated new layout nudge would only work against "keep everything
 * that already works, change only what the feedback asks for". */
export function pickCompositionHint(): string {
  const strategy = COMPOSITION_STRATEGIES[Math.floor(Math.random() * COMPOSITION_STRATEGIES.length)];
  return `For this generation specifically, if nothing in the user's request already implies a particular layout, position, or composition, use this approach: ${strategy} If the user's request does clearly imply a specific layout or position (in any language or phrasing), follow that instead — this is only a fallback suggestion for when the prompt leaves it open, never an override of the user's actual intent. It's also not a rule to apply blindly regardless of what the effect actually is: if the concept itself is inherently a single symmetric/radial form (an explosion, burst, shockwave, ripple, or pulse reacting to a hit), that form genuinely belongs anchored at one clear focal point — often the center — and displacing it off to an arbitrary position would look like a mistake, not a deliberate choice. In that case, express this composition idea through secondary variation (scale, layering, rotation, how far it reaches across the frame) instead of moving the whole form away from where it makes sense to be.`;
}
