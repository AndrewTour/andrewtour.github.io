# AGNT design contract

AGNT helps agents make the next call, log what happened and get back to the work.
The existing Campaigns styling and `design-cohesion.css` are the reference.
This document describes the app, not a new theme. Reuse its plain HTML/CSS/JS
components and tokens. No runtime design tooling or build step.

## Preserve approved surfaces

- Home: keep the existing metric rings, their logic, and navigation.
- Campaigns: flat and compact. Show the next action first. Keep secondary
  details behind labelled disclosures, not stacks of cards and pills.
  In Today, campaign work is a scheduled block with a due count and a link
  to Campaigns → Tasks, not an embedded checklist.
- Buyer List calling and Session Review: approval baselines. Compare their
  screenshots before and after unless a change to either is requested.
- Outreach: reuse Call/SMS icons and labels. Keep the main Log Outcome or
  Save & next action prominent. Never remove eligibility or evidence checks.
- Callbacks: keep the form's spacing when the keyboard opens. Only the visible
  scroll area should get smaller. Keep input, saving and navigation immediate.
  The range slider stops at $3m; an exact amount can exceed it.
- Market Updates: show the reported old and new comparable values without
  a tap. Leave missing information missing and retain evidence on demand.
  MarketPulse and Market Updates use the same flat price-comparison row
  and report disclosure. MarketPulse shows match context; only Updates
  offers session actions. If a phone shows a shorter range, the written
  source figure is still available in Report details and to screen readers.
  No list-entry animations.

## Review before shipping

1. Capture comparable before/after states from seeded data. Review both themes
   at 320/390/430 CSS px. Check critical actions with long values, keyboard
   open, and repeated input. Keep scrolling as the fallback for exceptional
   content, rather than clipping an action or shrinking targets.
2. Use visible focus and named controls. Where the calling UI sets 44px
   targets, don't shrink them to make a layout fit. Keep mobile text inputs
   at 16px where the existing UI does so to avoid input zoom.
3. Motion must explain feedback, not delay repeated actions. No new
   page entrances or layout animations for typing, slider movement or saving.
   Test interruption and reduced motion. If motion adds work with no useful
   feedback, remove it instead of layering another effect over it.
4. Measure the specific work reduced (e.g. local writes per edit burst).
   Browser fixtures are not evidence of speed on a physical iPhone.
   Preserve draft recovery, validation, and sync semantics. Keep test data
   synthetic and don't include live client screenshots in external tooling.

Process references: [Impeccable](https://github.com/pbakaus/impeccable) for
project constraints and before/after review; [Emil Kowalski's Skills](https://github.com/emilkowalski/skills)
for removable motion and fast, interruptible interactions; [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
for a responsive/accessibility checklist, not templates or dependencies.
