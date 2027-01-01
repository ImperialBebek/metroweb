# Windows Phone 8.1 transition audit

This audit covers Start, Phone, People and Messaging at normal speed with native motion set to 8.1. It combines live Hyper-V samples with the [decoded SDK resources and motion spec](../../design/07-motion.md) and [existing 240 fps measurements](wp81-240fps/fits.md). The emulator inbox was empty. Run `node apps/web/scripts/check-transitions.mjs` with Playwright Chromium or CHROMIUM_PATH to repeat the browser checks.

I exercised the TypeScript motion functions with an animate stub that records the keyframes and timing options. This checks the requested tracks. A Chromium check also sampled the Start return and checked the selected tile animation options (350 ms delay, 128 ms duration). Dropped frames and guest input latency remain unmeasured. Microsoft documents [the Windows Phone 8.x navigation transition families](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.media.animation.navigationtransitioninfo?view=winrt-28000). The native shell timings come from UIX.

## Start to Messaging

- Decoded (8.1) and Fitted. Tiles turn bottom-right first. Each launch turn lasts 128 ms. The app mounts after the last outgoing animation finishes. Messaging then feathers its visible rows in over 180 ms each, staggered by vertical position.
- Corrected the selected item delay. The former relative rule gave about 405 ms for Messaging at the default scroll position and varied with the other tiles. Use the decoded 350 ms for 8.1. The 128 ms turn now ends at 478 ms on the animation clock. The live guest has a small Messaging tile in the first row.

## Back from the app root

- Back uses backwardOut (102 ms per feathered row). The Start key uses forwardOut, reversing the turn direction. Both wait for the outgoing page before returning to Start.
- Decoded (8.1). NavigateToBackTile shows each tile 10 ms into its 300 ms turn. NavigateToBack fades app-list rows from 30 to 150 ms. Previously both appeared at eased offset 0.001. The 8.1 return now uses independent opacity animations and brings the neighboring pane into view behind the tiles.

## Open a Messaging thread

- Decoded (8.1). The selected name is the continuum source. Other rows turn away. The sampled delay difference for rows 114 px apart is 42.75 ms, close to the fitted 41 ms for threads to Messaging settings. That recording is a different destination.
- Estimated. The selected name waits 140 ms after the last other row starts. Its 120 ms exit ends 20 ms before the surrounding 140 ms fade finishes. PageStack waits for both before the 350 ms title arrival begins. Check the handoff in a recording before removing this gap.
- The app bar previously stayed still during feathered turns. It now slides separately. The thread route still needs a populated guest inbox for comparison.

## Back from a conversation

- Fitted. Content drops 185 px over 150 ms and fades from 110 to 150 ms. The recorded bubble disappears around 156 ms.
- Decoded (8.1). The title fades and shrinks for 300 ms. PageStack waits for it, so returning rows start no earlier than 150 ms after the drop ends. Rows turn in over 144 ms each and the original name returns over 200 ms. The recording measurements cover the bubble, not when the list starts. Measure that overlap before shortening the title.

## Recording on the running WP81 WVGA guest

Run [wp81.ps1](tools/wp81.ps1) from the repository root in Windows PowerShell with access to the local Hyper-V provider. No desktop focus or emulator window is required. The default action only captures the screen. Inspect the latest after.png before choosing tap coordinates. The example assumes Messaging is the small tile beside Phone. A different layout will target a different app.

```powershell
$tool = 'docs/evidence/footage/tools/wp81.ps1'
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $tool Snapshot
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $tool Tap -X 295 -Y 105 -RecordMs 1400
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $tool Back -RecordMs 1400
```

Use Start instead of Back to test the F2 path. Escape maps to Back. Each run prints a new folder under the ignored docs/evidence/private/wp81-automation directory. The 480 by 800 before and after images use guest coordinates. For recordings, frames.csv brackets each 240 by 400 sample with host elapsed milliseconds since input dispatch. The first capture follows the input call. The script caps each run at 500 samples and saves PNGs after sampling. Keep all frames private.

### Live observations

- A 1.4 s launch produced 78 samples. The Messaging tile was still visible alone at 441–458 ms. The page below the tray was black at 528–545 ms. By 669–685 ms the threads header was visible and the app bar was rising. These are host sampling windows from one run. They include guest scheduling and app startup. They do not identify the exact start of a keyframe.
- The inbox was empty. Tapping add opened a blank compose page. Three Back presses dismissed the keyboard, returned to threads and returned to Start. No message was entered or sent.
- A separate F2 return produced 80 samples in 1.4 s. App list entries appeared behind the turning tiles at 396–413 ms. Check this layering separately from tile timing.
- The observed return order was consistent with lower tiles arriving before the top-left Phone tile. Sampling can miss individual display refreshes. These observations retain the existing evidence labels.

## Phone and Messaging measurements

The Phone tile remained alone at 497-514 ms and had cleared by 531-549 ms. Messaging cleared by 528-545 ms. Timing starts at host dispatch, including the virtual click and guest response. Neither run establishes a precise input latency.

At half resolution the bar top went from y = 387 to 364 between 618 and 761 ms on Phone and between 616 and 753 ms on Messaging. On Messaging Back it moved from 371 at 85 ms to 400 at 194 ms. A 170 ms ease-out entrance and 130 ms ease-out exit approximate the sampled edges including the unsampled start.

Phone history remained visible under the keypad. The first key row rose from y = 345 at 151 ms to 204 at 235 ms and 153 at 459 ms. On Back it progressed from 153 at 99 ms to 181 at 236 ms and 334 at 329 ms. The fitted sheet now accelerates on exit. The former outgoing ease-out and sequential history turns put the movement in the wrong order.

## People and linked text screen

The live People launch showed the adjacent section sweeping in from the left of the contact list. On contact selection the hub faded around the name. The profile was visible by 393-411 ms with the title still settling. On Back the title, profile header and rows moved down together between 154 and 326 ms. The returning name was visible at 425-442 ms. The estimates follow the existing people-hub-wp81 motion work, adapted to the controls in this checkout.

Opening text from that card showed a blank conversation. Back turned its composer and title together, then restored the profile in staggered rows. No text was entered. This separate route does not establish timing for opening a populated thread in Messaging.

## Panorama wrap

Use `SwipeRight -RecordMs 1200` and `SwipeLeft -RecordMs 1200` with the same script. These horizontal gestures run between x = 70 and 410 at y = 480. The sample clock starts at press and InputCompletedMs marks release.

In the 8.1 People capture, dragging right from contacts revealed rooms and groups. At half resolution the title started near x = 12, moved to about 20 during the drag, reached x = 231 around 190 ms after release and reappeared from the left. Its settled right edge was x = 87 versus 134 on contacts and 110 on what's new. This gives about 47 logical pixels per section. The reverse gesture crossed the opposite edge. The 850 ms wrap duration and the use of this motion in other panorama hubs are Estimated.

In the SDK Photos app the PHOTOS label stayed fixed while the pivot headers moved from all to favorites. MetroWeb retains the earlier Photos panorama. Browser checks exercise both directions and interrupt a wrap in both People and Photos.

## Placeholder launch and exit checks

The eight placeholder entries previously shared the same three staggered elements. These observations from the running WVGA guest informed the [motion choices](../../design/07-motion.md#placeholder-apps).

- Games and Office opened with a swinging hub and sliding content. On both Back and Start, Games kept the background and rows attached. Office's title left before the places list finished turning away. The placeholder approximates each intro with a single content layer.
- Wallet's welcome page and the Data Sense overview turned together above their moving bars. The map surface also turned as a unit after the setup panel closed. The app list returned after Back.
- Mail opened the account chooser. Its providers appeared and left in order. No configured inbox was available.
- Store showed a connection failure. Internet Explorer showed its first-run settings prompt, which returned after Back. Start returned to the tiles. These modal flows give no reliable timing for normal browsing or Store navigation.

The Chromium regression check exercises all eight placeholder entries and checks that the two hub entrances can lead to different exits. It checks the final rotation direction separately for Back and Start with motion enabled and checks that reduced motion skips the turns.

## Remaining recording

With an existing test conversation, capture thread open and Back to threads. Repeat launch and return from the app list. Track the first and last moving tile, selected tile onset, first destination frame, name disappearance and reappearance, last visible bubble and first returning row. Compare relative times at 1× and the same viewport. Keep guest frames private.
