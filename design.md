# Quiet Terminal Design System

Calm, high-legibility developer aesthetic. Restrained color, one indigo accent, thin borders, monospace touches for labels and numbers. Light and dark follow the operating system. Product-agnostic.

- **Legibility over decoration:** separate surfaces with 1px borders and tone, not heavy shadows.
- **One accent:** indigo marks interaction (hover, focus, prices, featured). Everything else is neutral.
- **Quiet motion:** small lifts and color shifts only, and none under reduced motion.

Each value is defined once below. In code, reference tokens, never raw values. `web/src/styles/tokens.css` mirrors every token line in this file (`web/tests/tokens.test.ts` enforces it).

## Color

Semantic tokens. Light is the default; dark overrides the same names.

```css
:root {
  --bg-canvas: #FAFAF9;       /* page backdrop */
  --bg-surface: #FFFFFF;      /* cards, pills */
  --bg-accent-soft: #EEF2FF;  /* featured card, accent-tinted surface */

  --text-primary: #0F172A;    /* headings, body, card titles */
  --text-muted: #475569;      /* bio, descriptions, labels */
  --text-accent: #4F46E5;     /* prices, group labels, hover accents */

  --border-subtle: #E2E8F0;   /* default 1px border */
  --border-accent: #4F46E5;   /* hover and featured border */
  --focus-ring: #4F46E5;      /* focus outline */
}
```

```css
@media (prefers-color-scheme: dark) {
  :root {
    --bg-canvas: #0B0F14;
    --bg-surface: #121821;
    --bg-accent-soft: #1B2147;

    --text-primary: #E6EAF0;
    --text-muted: #9AA7B8;
    --text-accent: #A5ABFF;

    --border-subtle: #243042;
    --border-accent: #8B93FF;
    --focus-ring: #8B93FF;
  }
}
```

Approved text and UI pairings. `web/tests/tokens.test.ts` checks the ratios in both themes.

| Foreground | Backgrounds | Minimum ratio |
| --- | --- | --- |
| `--text-primary` | canvas, surface, accent-soft | 4.5:1 (WCAG AA text) |
| `--text-muted` | canvas, surface, accent-soft | 4.5:1 |
| `--text-accent` | canvas, surface, accent-soft | 4.5:1 |
| `--focus-ring` | canvas | 3:1 (WCAG AA non-text) |

## Typography

Fonts are self-hosted at build time from `astro.config.mjs`, which provides these variables:

- `--font-sans` (headings, body and UI): Inter, then `system-ui, sans-serif`.
- `--font-mono` (labels and prices): JetBrains Mono, then `ui-monospace, monospace`.

Sizes are rem (16px = 1rem). Use a token as `font`, with its `-tracking` token as `letter-spacing`. The values below are mobile first, and the desktop block overrides them at 768px and wider, the only breakpoint.

```css
:root {
  --text-display-xl: 700 2.25rem / 1.1 var(--font-sans);
  --text-display-xl-tracking: -0.03em;
  --text-display-lg: 700 1.375rem / 1.2 var(--font-sans);
  --text-display-lg-tracking: -0.02em;
  --text-heading-sm: 700 1rem / 1.3 var(--font-sans);
  --text-heading-sm-tracking: -0.01em;
  --text-body-lg: 400 1.0625rem / 1.55 var(--font-sans);
  --text-body-md: 500 0.9375rem / 1.4 var(--font-sans);
  --text-body-sm: 400 0.875rem / 1.5 var(--font-sans);
  --text-label: 500 0.75rem / 1.2 var(--font-mono);
  --text-label-tracking: 0.08em;
}
```

```css
@media (min-width: 768px) {
  :root {
    --text-display-xl: 700 3.5rem / 1.05 var(--font-sans);
    --text-display-lg: 700 1.5rem / 1.2 var(--font-sans);
    --text-heading-sm: 700 1.0625rem / 1.3 var(--font-sans);
    --text-body-lg: 400 1.125rem / 1.55 var(--font-sans);
  }
}
```

| Token | Mobile | Desktop | Use |
| --- | --- | --- | --- |
| `--text-display-xl` | 36 | 56 | Profile name (`h1`) |
| `--text-display-lg` | 22 | 24 | Featured card title |
| `--text-heading-sm` | 16 | 17 | Card title |
| `--text-body-lg` | 17 | 18 | Bio |
| `--text-body-md` | 15 | 15 | Pills |
| `--text-body-sm` | 14 | 14 | Card description |
| `--text-label` | 12 | 12 | Group heading (uppercase), price |

## Spacing, shape, depth and motion

Spacing: `--space-N` is N × 4px, set in rem.

```css
:root {
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-5: 1.25rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --space-10: 2.5rem;
  --space-12: 3rem;
  --space-16: 4rem;

  --radius-sm: 6px;        /* compact inputs, thumbnails */
  --radius-md: 10px;       /* media previews, badges */
  --radius-lg: 16px;       /* cards, grouped blocks */
  --radius-pill: 9999px;   /* pills, status tags */
  --border-width: 1px;

  --shadow-flat: none;
  --shadow-soft: 0 8px 24px -8px rgba(15, 23, 42, 0.18); /* hover lift on cards */

  --ease-out-smooth: cubic-bezier(0.25, 1, 0.5, 1);

  --duration-fast: 150ms;  /* color, border, press */
  --duration-base: 220ms;  /* hover lift */
}
```

## Layout

Layout is intrinsic, so components need no breakpoints.

```css
:root {
  --page-width: 880px;     /* max content width */
  --card-min: 20rem;       /* minimum card width in the auto-fill grid */
  --touch-target: 44px;    /* minimum height of a tappable pill */
  --embed-video-ratio: 16 / 9;       /* YouTube embed aspect ratio */
  --embed-height-fixed: 20rem;       /* fallback embed height */
  --embed-height-substack: 12.5rem;  /* Substack embed height */
  --embed-height-calendly: 41.25rem; /* Calendly embed height */
}
```

- **Mobile (below 768px):** one column. Name and bio are stacked and left-aligned. Cards are full width. Page gutter is `--space-4`.
- **Desktop (768px and up):** the page is at most `--page-width`. Cards sit in an auto-fill grid with columns of at least `--card-min`, which gives two columns at full width. The featured card always spans the full row. Pills wrap.
- Space between groups is `--space-10`. Space between cards is `--space-4`. Space between pills is `--space-3`.

## Components

| Component | Surface | Text | Shape |
| --- | --- | --- | --- |
| Page | `--bg-canvas` | `--text-primary` | one column, `--page-width` max |
| Profile name (`h1`) | canvas | `--text-primary`, `--text-display-xl` | |
| Bio | canvas | `--text-muted`, `--text-body-lg` | |
| Group label (`h2`) | canvas | `--text-accent`, `--text-label`, uppercase | |
| Link card | `--bg-surface`, 1px `--border-subtle` | title `--text-primary` `--text-heading-sm`; description `--text-muted` `--text-body-sm`; price `--text-accent` `--text-label` | `--radius-lg`, `--space-5` padding |
| Featured card | `--bg-accent-soft`, 1px `--border-accent` | title `--text-display-lg` | `--radius-lg`, `--space-6` padding |
| Social pill | `--bg-surface`, 1px `--border-subtle` | `--text-primary`, `--text-body-md` | `--radius-pill`, at least `--touch-target` tall |
| Embed | `--bg-surface`, 1px `--border-subtle` | provider content in a sandboxed `iframe`; title is the accessible name | `--radius-md`, full width; YouTube `--embed-video-ratio`, Substack and Calendly fixed heights |
| Avatar (added by the personalization spec) | | | circle, 96px on mobile, 120px on desktop, 2px `--border-accent` ring, `alt` text required |

- The whole card is one link. The title wraps and is never cut off. The price stays on one line, top right.
- Each group is a `section` labelled by its `h2`, with its links in a `ul`.

## Interaction states

- **Hover:** `translateY(-2px)`, `--shadow-soft`, and the border turns `--border-accent`.
- **Press:** `scale(0.985)`.
- **Focus visible:** 2px solid outline in `--focus-ring`, 3px offset, in both themes.
- **Reduced motion:** color and border changes stay, and movement (lift, scale) stops.

```css
:root {
  --hover-lift: translateY(-2px);
  --press-scale: scale(0.985);
  --focus-outline: 2px solid var(--focus-ring);
  --focus-offset: 3px;
}
```
