# Built-in app roadmap

Roadmap for the original eight placeholders in the [launcher](../apps/web/src/start/apps.ts). Outlook has a local mailbox, reader and composer. Seven placeholders remain.

## Scope and evidence

Keep the [version baseline](design/README.md#version-baseline) of Windows Phone 8.0 with documented 8.1 choices. The [transition audit](evidence/footage/wp81-transition-audit.md) covers the running 8.1 WVGA emulator. It establishes how certain screens move. It does not establish the layout of an inbox, store catalog or browser page behind a setup dialog.

Use fictional, local data for the first releases. Preserve each app's existing ID and tile position. Make simulated actions clear at the point of use. Real accounts, mail delivery, payment processing, file conversion, arbitrary web browsing and online routing would each need a separate design decision. No new service is needed for these milestones.

## Phase 1 — Outlook and Data Sense

### 1. Outlook (`outlook`)

The emulator's mail tile opened the account chooser. The mailbox layout and motion are **Estimated**. The local build covers steps 1–3. Search works within the selected folder. Compose and reply support one recipient and plain text. Send stores the message locally in sent.

1. **Read and return.** Add a local sample mailbox in `apps/web/src/data/mail.ts`. Seed five unread messages to match the existing tile. Give messages stable IDs, sender addresses, timestamps, subject, preview, body and read state. Resolve known senders against [People](../apps/web/src/data/contacts.ts) by email. Preserve readable names for unknown senders.
2. **First playable build.** Register `OutlookApp` in the [registry](../apps/web/src/apps/registry.ts). Use a pivot for all and unread, a message page and an empty state. Mark a message read on opening. Derive the [tile](../apps/web/src/start/Tile.tsx) badge from the same store and remove the fixed count. Keep the list's scroll position and selected view on Back. If a row disappears from unread, return focus to the next available row or the header.
3. **Mailbox actions.** Add flag, mark unread, delete with recovery, folders and search. Then add local compose and reply with recipient selection from People, saved drafts, and a simulated Sent folder. Back from a changed draft offers save, discard or cancel. Show that mail stays on the device before the user can send.
4. **Acceptance.** In a fresh browser profile, open the same unread message twice and check that the count goes from five to four only once. Return to Start and reload. Mark it unread and check five again. Read all messages and check that the badge clears. Test draft recovery separately.

For draft recovery, change a reply and press Back. Cancel keeps editing, save stores the reply and discard abandons the changes. Reopen a saved draft, edit it and discard to check the original survives. Reload while editing a new message and check drafts. Delete it, restore it from deleted and check that it returns to drafts.

### 2. Data Sense (`datasense`)

The emulator showed the setup question, overview and usage pivot, circular chart, and limit control. Capture the limit picker and reset flow before implementing them. Use a fictional usage ledger for cellular and Wi-Fi totals, per-app breakdown and a monthly limit. Start with the current tile's 412 MB of 1 GB. Explain that the data is simulated. The browser cannot provide phone-wide carrier usage.

**Acceptance.** Changing a limit updates the overview and tile together. Exercise no limit, zero usage, over-limit and a new billing period. Back from an unsaved change restores the old value. Preserve the whole-page turn on launch and exit.

## Phase 2 — Office and Wallet

| App | First usable flow | Acceptance |
|---|---|---|
| Office (`office`) | Recreate the observed places and recent hub. Open the tile's sample trip notes and budget as a readable document and grid. Support local edits to notes and simple cell values. Use structured sample data. | Open a file from places, edit, return and reopen from recent. Check the tile's order after reload. Keep the hub entrance and staggered exit. |
| Wallet (`wallet`) | Recreate the observed welcome screen, then a local card list, pass details and a fictional coffee card. Add, rename and remove sample passes. | The initial coffee balance matches the tile. Changing the featured pass updates Start. An empty wallet has a clear add action. Never collect payment credentials. |

Keep Office document state separate from OneNote. Reuse a viewer or picker in the package only when the same control works for other Metro apps.

## Phase 3 — Store and Games

| App | First usable flow | Acceptance |
|---|---|---|
| Store (`store`) | Build a small offline catalog with search, details, local install/remove and updates. The emulator only showed a connection failure. Source the catalog screens separately. | The three initial updates come from catalog state. Applying an update reduces the badge. Removing a sample app clears its launcher entry. Built-ins remain available. |
| Games (`games`) | Recreate the observed collection, empty state and Games Store link. Include an original playable mini-game, local scores and a resume action. | A game installed in Store appears in the collection. Back returns from the game to the hub. The hub opens with a swing and exits as one page. |

Before implementing install, separate the fixed built-in registry from a list of bundled demo apps enabled by local state. Install only enables code shipped with the phone. Define how the Games Store link returns to Games before adding that cross-app route. Test Back, Start and browser Back independently.

## Phase 4 — Maps and Internet Explorer

| App | First usable flow | Acceptance |
|---|---|---|
| Maps (`maps`) | Start with an original offline neighborhood, pan and zoom, place search, pins, favorites and a sample route. The emulator showed location permission and map setup. | Search and saved places work without geolocation. Map panning never flips the app page. Back closes details before leaving the map. Clearly label sample directions. |
| Internet Explorer (`ie`) | Build the address bar, tabs, favorites and history around a bundled set of local sample pages. The emulator stopped at first-run settings. | Each tab retains its own history. Back follows page history before closing the app. Unsupported addresses give a clear explanation. No remote page is loaded silently. |

These two apps need dedicated gesture and navigation tests. Decide separately whether a later version should offer external browsing or real map data.

## Release checks for every app

- Record the guest's launch, main task, a detail view, Back and Start where available. Keep captures under `docs/evidence/private/`. Document unavailable screens and label values using the [evidence rules](design/README.md#source-labels). Use original assets and fictional content.
- Follow [AppProps](../apps/web/src/apps/types.ts), [PageStack navigation](design/08-navigation.md), shared Metro controls and the [local store pattern](../apps/web/src/data/persist.ts). Keep app data in the phone. Add generally reusable controls to the package with public documentation.
- Replace the placeholder test for that app in [check-transitions.mjs](../apps/web/scripts/check-transitions.mjs) with checks for the real first screen and its exit. Test launches from both tiles and the app list. Include keyboard navigation, touch, light and dark themes, reduced motion and a narrow screen.
- Check reload, empty states, missing data and offline behavior. Confirm that Back closes a popup first, then a detail page, then the app. Verify that Start returns to tiles and preserves saved data.
- Update the design docs and affected assets. Run `npm run lint`, `npm run lint:metro`, `npm run build` and `node apps/web/scripts/check-transitions.mjs`. Review the running build against the emulator before marking a milestone complete.
