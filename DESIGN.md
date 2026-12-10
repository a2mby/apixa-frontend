# Design

The portal looks like a carbon-copy form on a gray-green desk. One definition is the top sheet. The yellow and pink sheets behind it are the copies that definition produces. That stack is the landing page only. Docs and tools stay on the same paper and type, without repeating the stack.

## Product

Apixa defines a resource once and returns a typed client. The page has to show that definition and the operations it creates. It does not show metrics, testimonials, or a feature grid.

## Type

- UI: Atkinson Hyperlegible, 400 and 700.
- Code and field values: Courier Prime.
- Body size 1.0625rem, line-height 1.55, measure 68ch.
- The title is one sentence, tight leading, tracking about -0.03em, left aligned.

## Color

| Token         | Light     | Dark      |
| ------------- | --------- | --------- |
| Desk          | `#d7ddd8` | `#141816` |
| Form          | `#f7f8f6` | `#1c2420` |
| Ink           | `#1a1f1c` | `#e7f0ea` |
| Soft ink      | `#3c4740` | `#c5d2cb` |
| Rule          | `#c5cdc8` | `#314038` |
| Carbon yellow | `#e3d56a` | `#4a4524` |
| Carbon pink   | `#e7b7c2` | `#4a3036` |
| Stamp         | `#9f2d2d` | `#ffb4ab` |

The stamp color is for the version mark and for errors. Links in docs use a darkened yellow-ink (`#6d6220` on the form) so they are not the same red as errors.

## Layout

Left aligned. The landing sheet is the only elevated surface. Later sections are separated by space and a heading, not by a row of cards. Operations are a table because they are a table: call, method, path, result.

Buttons are rectangular, 2px radius, ink fill or ink outline. Press scales to 0.98. Reduced motion removes that scale.

## Code

Code sits in a ruled field (`--code-bg`) with Courier Prime. Docs use the same mono stack through Starlight's `--sl-font-mono`.

## Motion

- The sheet stack does not animate.
- The architecture page moves one marker between pipeline steps with GSAP (`power2.out`, 0.35s) after a click. Reduced motion jumps the marker.
- The playground output uses Motion for a short ease-out when a run finishes. GSAP is not used on that panel.
- No scroll hijacking. ScrollTrigger is not loaded.

## Accessibility

WCAG 2.2 AA is the target. Visible focus uses the stamp color. The theme follows `prefers-color-scheme` until the visitor chooses. Playground controls are real buttons. The mock diagram has a title and a description. Tables have headers.

## Responsive

Under 800px the playground and the settings fields stack. The carbon sheets keep a smaller offset so they stay on screen. Navigation wraps.

## Do not

- Repeat the sheet stack on every section.
- Add a card grid, gradient text, glass panels, or a one-sided accent bar.
- Invent usage numbers.
- Animate the pipeline on load.
- Use Motion and GSAP on the same element.

## Review

A change is ready when the home page still states what Apixa does in the first heading, Stable and Next are visibly different, code is Courier Prime, and the checks in `website/AGENTS.md` pass.
