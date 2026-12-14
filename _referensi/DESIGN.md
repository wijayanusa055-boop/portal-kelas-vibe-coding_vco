---
name: Portal Belajar Vibe Coding
colors:
  surface: '#FFFFFF'
  surface-dim: '#d2d9f4'
  surface-bright: '#faf8ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f3ff'
  surface-container: '#eaedff'
  surface-container-high: '#e2e7ff'
  surface-container-highest: '#dae2fd'
  on-surface: '#131b2e'
  on-surface-variant: '#3e4947'
  inverse-surface: '#283044'
  inverse-on-surface: '#eef0ff'
  outline: '#6e7977'
  outline-variant: '#bdc9c6'
  surface-tint: '#006a63'
  primary: '#005c55'
  on-primary: '#ffffff'
  primary-container: '#0f766e'
  on-primary-container: '#a3faef'
  inverse-primary: '#80d5cb'
  secondary: '#855300'
  on-secondary: '#ffffff'
  secondary-container: '#fea619'
  on-secondary-container: '#684000'
  tertiary: '#7f4025'
  on-tertiary: '#ffffff'
  tertiary-container: '#9c573a'
  on-tertiary-container: '#ffe5db'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#9cf2e8'
  primary-fixed-dim: '#80d5cb'
  on-primary-fixed: '#00201d'
  on-primary-fixed-variant: '#00504a'
  secondary-fixed: '#ffddb8'
  secondary-fixed-dim: '#ffb95f'
  on-secondary-fixed: '#2a1700'
  on-secondary-fixed-variant: '#653e00'
  tertiary-fixed: '#ffdbce'
  tertiary-fixed-dim: '#ffb598'
  on-tertiary-fixed: '#370e00'
  on-tertiary-fixed-variant: '#72361b'
  background: '#faf8ff'
  on-background: '#131b2e'
  surface-variant: '#dae2fd'
  primary-hover: '#115E59'
  primary-soft: '#CCFBF1'
  focus-ring: '#99F6E4'
  accent-text: '#431407'
  bg: '#F8FAFC'
  text-muted: '#475569'
  border: '#E2E8F0'
  success: '#15803D'
  success-soft: '#DCFCE7'
  warning: '#B45309'
  warning-soft: '#FEF3C7'
  danger: '#B91C1C'
  danger-soft: '#FEE2E2'
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 46px
  display-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 30px
    fontWeight: '700'
    lineHeight: 36px
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 35px
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 30px
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 29px
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 18px
    letterSpacing: 0.02em
  code:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  margin: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system establishes a calm, encouraging, and editorial digital workspace for an online coding education platform. Designed for learners and aspiring developers in Indonesia, the interface evokes the feeling of a focused, well-organized mentor's desk rather than a noisy e-commerce marketplace.

### Design Style
- **Minimalism & Editorial Clarity:** Generous whitespace, a restrained single-accent palette, and high-contrast typography keep the learner's attention on course content, video lessons, and code snippets.
- **Calm Professionalism:** Soft, diffused shadows and subtle `1px` borders create gentle separation between cards and panels without visual clutter.
- **Honest System States:** The interface communicates progress and verification states transparently—clearly distinguishing between pending, verified, rejected, and locked states—without artificial urgency, star ratings, or marketing tropes.
- **Accessibility-First:** Every interactive element meets WCAG AA contrast standards, maintains generous touch targets (`44×44px` minimum), and respects reduced-motion preferences.

## Colors

The color palette is built around a calming deep teal (`#0F766E`) paired with a crisp slate-tinted canvas (`#F8FAFC`) and pure white surfaces (`#FFFFFF`). Amber (`#F59E0B`) is reserved strictly for "Baru" (New) badges and progress highlights.

### Color Roles & Contrast
- **Primary (`#0F766E`):** Used for primary action buttons, active links, and active navigation icons (5.5:1 contrast on white). Hover states deepen to `#115E59` (7.0:1).
- **Primary Soft (`#CCFBF1`):** Used for active sidebar navigation backgrounds and subtle chips, always paired with `#115E59` text.
- **Focus Ring (`#99F6E4`):** Applied as a `2px` outer ring on focused primary buttons.
- **Secondary / Accent (`#F59E0B`):** Used exclusively for "Baru" tags and progress indicators, paired with `#431407` text for legibility.
- **Neutrals:** `#0F172A` for headings and primary copy (16:1 contrast), `#475569` for metadata and captions (7.4:1 contrast), and `#E2E8F0` for hairline borders.
- **Semantic Statuses:**
  - **Success (`#15803D` on `#DCFCE7`):** Verified or completed states (*Terverifikasi* / *Selesai*).
  - **Warning (`#B45309` on `#FEF3C7`):** Pending verification states (*Menunggu*).
  - **Danger (`#B91C1C` on `#FEE2E2`):** Rejected or error states (*Ditolak*).
- **Backdrop Overlay:** Modals use a `40%` black (`rgba(0, 0, 0, 0.4)`) backdrop.

## Typography

The type system pairs **Plus Jakarta Sans** for all headings, UI labels, and body copy with **JetBrains Mono** exclusively for code snippets and technical blocks. Generic system fonts and Inter are explicitly avoided to maintain a warm, editorial character.

### Hierarchy & Scaling
- **Display & Headlines:** Hero titles scale from `40px` on desktop down to `30px` on mobile, while `H1` scales from `28px` to `24px`.
- **Body Copy:** Set at `16px` with a generous `1.6` line-height (`26px`) for comfortable long-form reading in Bahasa Indonesia. Reading columns are capped at `720px` max-width.
- **Captions & Labels:** Set at `12px` with `500` weight and `0.02em` letter-spacing for metadata, badges, and timestamps.
- **Code Blocks:** Rendered in `14px` **JetBrains Mono** with `1.6` line-height for clear syntax legibility.

## Layout & Spacing

The layout uses a centered, fluid 12-column grid built on a strict `4px` base unit. Content is contained within a maximum width of `1180px`–`1200px` with generous outer margins to preserve whitespace.

### Grid & Breakpoints
- **Mobile (`< 640px`):** Side padding is `20px`. Data tables collapse into stacked cards, and the sidebar is replaced by a fixed bottom navigation bar containing 3–5 primary items.
- **Tablet (`640px – 1023px`):** Side padding expands to `24px`–`32px`, and multi-column course grids adapt from 1 to 2 columns.
- **Desktop (`≥ 1024px`):** Side padding is `32px`. Dashboard views feature a persistent `240px` left sidebar. Course material pages use a `280px` left syllabus panel paired with a `16:9` video player on the right.
- **Touch & Interaction Spacing:** All interactive targets maintain a minimum `44×44px` hit area with at least `8px` (`space-sm`) between adjacent buttons.

## Elevation & Depth

Visual hierarchy relies on **ambient shadows** and **low-contrast hairline borders** rather than heavy drop shadows or glowing effects.

- **Resting Surfaces:** Cards and panels sit on `#FFFFFF` over the `#F8FAFC` canvas, defined by a `1px solid #E2E8F0` border and a subtle resting shadow (`0 1px 2px rgba(15, 23, 42, 0.06)`).
- **Interactive & Floating Surfaces:** Hovered course cards and modal dialogs elevate with a soft, diffused shadow (`0 8px 24px rgba(15, 23, 42, 0.08)`).
- **Overlays:** Modals and drawers dim the underlying interface with a `40%` black backdrop (`rgba(0, 0, 0, 0.4)`).
- **Motion:** Transitions animate only `transform` and `opacity` over `180ms ease-out`, respecting `prefers-reduced-motion`.

## Shapes

The shape language balances approachability with structured precision using consistent corner radii:
- **Cards & Panels:** `12px` (`0.75rem`) border-radius for course cards, syllabus containers, and modals.
- **Buttons & Inputs:** `8px` (`0.5rem`) border-radius for all form controls, buttons, and code blocks.
- **Badges & Chips:** `999px` (full pill) for status badges, "Baru" tags, and category chips.

## Components

All UI components use **Lucide** line icons (`16px` inline, `20px` in buttons, `24px` in navigation). Emojis are strictly prohibited as UI icons. All copy is written in clear, encouraging Bahasa Indonesia.

### Buttons
- **Primary Button:** `#0F766E` background, `#FFFFFF` text, `8px` radius, `44px` minimum height. Hover shifts to `#115E59`; active press scales to `0.98`; focus displays a `2px` `#99F6E4` ring.
- **Secondary Button:** `#FFFFFF` background, `#0F172A` text, `1px solid #E2E8F0` border, `8px` radius.
- **Single Primary Action:** Limit each screen or card to one primary CTA (e.g., *Mulai Belajar* or *Lanjutkan*).

### Chips & Status Badges
- **Category / Active Chips:** `#CCFBF1` background with `#115E59` text and `999px` radius.
- **New ("Baru") Tag:** `#F59E0B` background with `#431407` text.
- **Status Badges:** Pill-shaped (`999px`) using semantic soft backgrounds: *Terverifikasi* (`#15803D` on `#DCFCE7`), *Menunggu* (`#B45309` on `#FEF3C7`), and *Ditolak* (`#B91C1C` on `#FEE2E2`).

### Cards
- **Course Card:** `#FFFFFF` surface, `1px solid #E2E8F0` border, `12px` radius, resting shadow. On hover, translates up `2px` with the elevated shadow (`0 8px 24px rgba(15, 23, 42, 0.08)`).

### Input Fields, Checkboxes & Radio Buttons
- **Inputs:** `#FFFFFF` background, `1px solid #E2E8F0` border, `8px` radius, `44px` minimum height. Focus state applies a `2px` `#0F766E` ring.
- **Checkboxes & Radios:** `44×44px` touch target wrapper, `#0F766E` fill when checked, paired with `16px` **Plus Jakarta Sans** labels.

### Lists & Syllabus
- **Syllabus List:** Vertical list inside the `280px` desktop sidebar. Active lessons highlight with `#CCFBF1` background and `#115E59` text; completed lessons display a `#15803D` Lucide check icon.
- **Toast Notifications:** Appear for `4 seconds` with soft elevation and concise Bahasa Indonesia feedback.