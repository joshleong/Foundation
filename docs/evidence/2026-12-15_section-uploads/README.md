# Uploads within a section

Playwright ran `apps/client/e2e/section-uploads.spec.ts` against a disposable local Foundation server. All three checks passed. Each image is a synthetic fixture. The screenshots use day and night paper.

- The [day](sample-light.png) and [night](sample-dark.png) design specimens were checked at 260, 400 and 560 px and captured at 260 px at double resolution.
- Dropping four PNGs showed three 72 px stills in the destination [by day](section-light.png) and [at night](section-dark.png). The test held the network to inspect progress, expanded the list to verify the three concurrent transfers, then released it.
- The server accepted all four files and the [day](added-light.png) and [night](added-dark.png) receipts cleared by themselves. A simulated 503 kept [the failure](retry-light.png) [visible](retry-dark.png) until a retry reached the server. A successful upload to a second section cleared independently.

The test exercises the shared client queue in Chromium. It does not use the production server or personal files.
