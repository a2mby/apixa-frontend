# Design

A quiet, precise developer-tool surface. Near-white or near-black canvas, one ink, real code. The brand is the carbon copy: one definition is the top sheet, and the yellow and pink sheets behind it are the copies that definition produces. That stack appears once, behind the hero code window, and in the logo mark.

## Product

Apixa defines a resource once and returns a typed client. The page has to show that definition and the operations it creates. It does not show metrics, testimonials, or a feature grid.

## Type

- UI: Geist Variable (`@fontsource-variable/geist`), 400–650.
- Code: Geist Mono Variable.
- Body 1rem / 1.6. Lede 1.075–1.18rem. Measure 68ch.
- Headings 600–650 weight, tracking -0.025em (sections) to -0.055em (hero), `text-wrap: balance`.
- Kickers above section headings: mono, uppercase, 0.78rem, accent color.

## Color

Tokens live in `src/styles/tokens.css` and flip on `:root[data-theme="dark"]`.

| Token           | Light     | Dark      |
| --------------- | --------- | --------- |
| `--bg`          | `#fafaf9` | `#0a0b0a` |
| `--surface`     | `#ffffff` | `#121413` |
| `--surface-2`   | `#f3f4f2` | `#181b19` |
| `--ink`         | `#0c0d0c` | `#eeefed` |
| `--ink-soft`    | `#565c58` | `#a3aaa5` |
| `--rule`        | `#e5e7e4` | `#222624` |
| `--accent`      | `#6b5f12` | `#ecdf7c` |
| `--carbon-*`    | yellow `#e9db6c`, pink `#efbcc8` (muted in dark) | |

HTTP methods have their own tokens (`--m-get`, `--m-post`, `--m-put`, `--m-patch`, `--m-delete`) and appear only as method badges. `--stamp` is for errors.

## Layout

Left aligned, 1180px max. The installation page centers its headings and uses card grids with almost no prose. One top bar (`src/components/Topbar.astro`) serves the portal and, through the Starlight `Header` override, the docs. A sticky header with a hairline once the page scrolls. Sections are separated by space and a kicker + heading. Operations are a real table (call, method, route, returns). Under 640px the table becomes stacked rows.

Surfaces: 10px radius for panels, 14px for the hero window and the ⌘K menu, 8px for buttons and inputs. Buttons: ink fill (primary), bordered surface (secondary), ghost (toolbar). Press scales to 0.97.

## Code

Home page code is highlighted at build time with shiki through Astro's `<Code>` (dual `github-light` / `github-dark-dimmed`, `defaultColor={false}`, switched by `data-theme`). Theme objects are imported from `shiki/themes/*` because theme names are not resolved inside the Astro build. Docs use Starlight's Expressive Code. The playground uses CodeMirror.

## Libraries

- `@base-ui/react`: the playground's example picker (Select) and the installation page's package-manager and agent switchers (Tabs).
- `cmdk`: the ⌘K / Ctrl+K menu over pages, docs, and playground examples (`PortalChrome.tsx`). It replaces Starlight's Pagefind dialog, so search works in `astro dev` too.
- `sonner`: toasts for copy actions and failed runs. One `<Toaster>` lives in `PortalChrome`.
- `motion`: the playground output settles after a run.
- `gsap`: the architecture page marker only.

## Motion

- Hover and press: CSS transitions, 120–200ms, `--ease-out`. Cards lift 2px on hover.
- Entrance: elements marked `data-reveal` rise 12px and fade in once as they enter the viewport (640ms, staggered with `--d`). The script is inline in `Portal.astro` and does nothing under reduced motion, so content is never stuck hidden.
- Home: the carbon copies fan out from behind the code window after it lands. Installation: cards rise again when a package-manager or agent tab changes.
- Select popup and ⌘K menu: scale 0.97 → 1 with fade, under 200ms.
- The architecture marker moves with GSAP (`power2.out`, 0.35s).
- No scroll-driven animation. `prefers-reduced-motion` collapses all transitions.

## Accessibility

WCAG 2.2 AA. Visible focus uses the accent. The theme follows `prefers-color-scheme` until the visitor chooses. Hero code tabs follow the WAI-ARIA tabs pattern. The CodeMirror textbox gets its label through `EditorView.contentAttributes`. Icon buttons have names.

## Do not

- Add a card grid of features, gradient text, or glass panels.
- Repeat the carbon stack outside the hero and logo.
- Invent usage numbers.
- Type a version number into `src/`, including numbers that only look like versions (SVG paths). Put icons like that in `public/`.
