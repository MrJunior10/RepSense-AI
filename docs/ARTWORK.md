# Sprint hero

The built-in OpenAI image generation tool created [the local background](../frontend/public/sprint.png). It depicts a fictional runner. Text, logo, color adjustment and responsive crops are implemented separately in SVG, HTML and CSS. The photograph is decorative and contains no interface text.

## Generation prompt

```text
Use case: ads-marketing
Asset type: a single ultra-wide hero background photograph with editorial sports art direction for a premium Indian fitness app, full bleed 3:1 landscape.
An elite athletic Indian man, late 20s, thick textured short black hair and tidy short beard, dressed in a plain black sleeveless technical running top, mid explosive sprint towards the LEFT. Tight side profile from the waist up, leaning low and forward as he accelerates, one arm bent pumping in front with relaxed fingers, his other arm driving back. Determined focused expression. Ultra-real photographic detail, sweat and dramatic crisp sculpting highlights on his cheek, hair, and muscular shoulders. Freeze his face, subtle directional motion effects trailing to the right. Premium photographed sportswear campaign in striking BLACK AND WHITE with NEON YELLOW-LIME graphics.
Composition is critical: head at 63 percent across the canvas, hair just under top edge, entire face clearly visible in the upper middle height, shoulders to its right at center height, strong diagonal torso goes off the bottom edge to the right. Athlete fills the RIGHT HALF. Keep the left 43 percent near pure black empty negative space blending into the scene, no copy. On a black studio background behind the athlete on the right only, two big bold parallel steep diagonal acid yellow-green (#C0FF35) speed slashes rising towards upper right, with slightly distressed grain texture, a few thinner angled hairlines, subtle grey streaks, chalk dust and flecks of lime in motion. These graphic shapes are partially obscured by his body, creating dynamic contrast and depth against the black and white photo. Background should fall off to black at far edges. No scenery, no gym equipment, no green glow. Sophisticated, gritty, stylish high-contrast sports photography.
NO text, NO letters, no logo, no numbers, no watermark, no borders, no UI, no other people.
```

## Phase 4 setup diagrams

[ExercisePicker.tsx](../frontend/src/training/ExercisePicker.tsx) contains original, inline SVG schematics for floor push-ups, single-arm curls and alternating side lunges. The two positions demonstrate the counting sequence. They are labeled setup examples, independent of live pose data, and add no third-party image files. Phase 4.1 reuses the original sprint artwork. Existing artwork and model licenses are unchanged.

## Side-view setup example

The built-in OpenAI image generator created [frontend/public/squat.png](../frontend/public/squat.png) for the camera-off guide. The fictional adult is an illustration of framing. The image disappears when the camera starts. The isolated browser check also uses it as a static, non-camera input for the real detector. It supplies no reference count or form standard. Review rights and terms before external distribution.

```text
Use case: photorealistic-natural. Single editorial fitness photograph for the empty state of a camera setup guide on a premium Indian fitness app. 16:10 landscape full bleed. A fit adult Indian woman, early thirties, black ponytail, graphite athletic tee, charcoal leggings with a slender muted lime seam and off-white training shoes. Full length, exactly in side profile facing to the right, doing a comfortable controlled mid-depth bodyweight squat with heels flat and hands lightly clasped out in front for balance. Her entire silhouette is fully visible including shoes with 16 percent empty margin above and below for a guide UI. Position the athlete centered, camera level near hip height, realistic human proportions and posture. Dark black minimalist fitness studio backdrop, textured rubber floor with subtle perspective lines, dramatic crisp white side lighting on the figure, one restrained diagonal slash of electric yellow-lime across the far right background. Near-monochrome black and white photo with only the lime accent. Strong contrast, athletic brand photography, true to life. No text, logo, numbers, overlay, graphs or watermarks. No other people, no equipment.
```
