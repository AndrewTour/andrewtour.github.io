# AGNT v2.32.1 | Main

Restores the v2.31.8 appearance across the app, including text weights, metric layout, navigation, colours and control dimensions. Retains metric accessibility labels, keyboard focus, press feedback, progress animation and reduced motion support.

The service worker checks unchanged modules against their original v2.31.8 identifiers. The new cache and asset version is 2.32.1-main-ui1. Replace the static site files as usual. No configuration changes are required.

Updated design-cohesion.css, index.html, app.js, runtime.js, service-worker.js and RELEASE-NOTES.md.

# AGNT v2.32.0 | Main

Based on v2.31.8 Main App Only. Replace the existing static site files at the same path. No build or configuration changes are required.

- Today groups counts with their labels on taller phones. Short screens retain the compact layout.
- Active tabs use an orange line and stronger text. The People filters have wider touch targets.
- Updated contrast, spacing and controls across the workspace, including Campaigns, GCI, Schedule and profiles.
- Metric buttons have descriptive accessibility labels. Press feedback respects reduced motion.
- The service worker and versioned asset URLs use 2.32.0-main-ui1.

Changed design-cohesion.css and index.html. Version updates only in app.js, runtime.js and service-worker.js. Added RELEASE-NOTES.md.
