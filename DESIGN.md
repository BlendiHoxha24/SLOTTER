# SLOTTER design system — "clay time"

Direction: **Surrealism + neumorphism**, art-directed, not a dashboard template. The product
feels like warm sculpted clay under evening light: soft raised surfaces, carved inputs, time
slots as pressable "pebbles", and one surreal still life (a clock dial lying on a plain with one
hour slot lifted out — `HeroScene`). Everything else stays quiet so that moment carries the brand.

Tokens live in `apps/web/src/index.css` (`@theme`). Never hard-code other colours.

## Rules

1. **One accent.** Ember (`bg-ember-600`, `text-ember-700`) is only for the single primary
   action of a view, selected states and focus rings. Never for decoration or large areas.
2. **Status colours mean status** (`pending`, `confirmed`, `rejected`, `cancelled`, `completed`,
   `noshow` + `-tint`). Always paired with a text label (`StatusBadge`). Never decorative.
3. **Depth never carries meaning alone.** Every raised surface keeps its hairline outline; every
   control has a visible `:focus-visible` ring; disabled states also change opacity and cursor.
4. **Contrast:** body text `text-ink` / `text-ink-soft`; secondary text `text-ink-muted` (5.3:1).
   Never lighter than `ink-muted` for text.
5. **Type:** headings use Fraunces (`h1–h3` get it automatically, soft/wonky axes on) at 400–600;
   UI text Instrument Sans. Sentence case. No tracked uppercase labels. Numbers that line up use
   `.tabular`.
6. **Spacing** on the 4 px Tailwind scale. Page padding `px-4 sm:px-6`, sections `gap-6`/`gap-8`.
7. **Radii:** `--radius-sm` 10 (inputs), `--radius-md` 16 (small cards, notices), `--radius-lg` 24
   (surfaces, dialogs), pills for buttons/pebbles. Nested radii shrink inward.
8. **Motion:** transform/opacity only, `--ease-out`, 150–520 ms, at most one entrance per screen
   (`motion-safe:animate-rise`). No looping animation, no parallax, no glow, no gradients on UI
   chrome (gradients are allowed only inside illustrations).
9. **No invented content:** no fake testimonials, ratings, counts or logos. Empty states say what
   to do next.
10. **Responsive:** check 375, 768, 1440 px. Touch targets ≥ 44 px (`min-h-11`).

## Components (`apps/web/src/components`)

| Component | Use |
| --- | --- |
| `.surface` | raised card/panel (rounded-lg, raised shadow + hairline) |
| `.surface-flat` | low-emphasis panel/list row container |
| `.well` | carved/inset area (selected nav item, empty-state icon) |
| `.field-input` | inputs/selects/textareas (inset) — use `TextField`, `SelectField`, `TextArea`, `Toggle`, `Checkbox` from `ui/Field` |
| `.pebble` | pressable choice (time slot, chip, filter). Selected: `aria-pressed="true"` / `data-selected="true"` |
| `Button` / `ButtonLink` / `IconButton` | variants `primary` (ember, one per view), `secondary` (raised clay), `ghost`, `danger` |
| `StatusBadge` | appointment status |
| `Spinner`, `Skeleton`, `EmptyState`, `ErrorState`, `Notice`, `PageHeader`, `Pagination` | `ui/Feedback` |
| `Dialog` | native `<dialog>` modal; bottom sheet on mobile |
| `useToast()` | success/error confirmations after mutations |
| `DashboardLayout` | business + admin shell |

## Data and copy

- All server state via TanStack Query; mutations invalidate the affected query keys.
- API calls through `lib/api.ts` (`get/post/patch/put/del`, CSRF handled). Errors are `ApiError`
  with `code`, `message`, `details` — show `message`; map `details` onto form fields with
  `applyServerErrors`.
- Forms: React Hook Form + `zodResolver` with the schemas from `@slotter/shared`.
- Strings: `t('…')` from `src/i18n`; add keys to the area's file in `src/i18n/en/`.
- Dates/times: `lib/format.ts`, always in the **business** timezone.
