# Final manual QA checklist

Run each row at 360 px, tablet and desktop, in light and dark, in English and Kiswahili. Tick only what you actually saw.
Automated results for the last run are in the root `CHANGES.md`. NOTHING below was run by the assistant: it needs a browser, a phone and the live services.

| # | Check | 360 px | Tablet | Desktop | Light | Dark | EN | SW |
|---|-------|--------|--------|---------|-------|------|----|----|
| 1 | Upload a product photo and a product video (also one above 6 MB) | | | | | | | |
| 2 | Pay with a saved mobile money number, then with another number (PIN prompt still required, nothing auto-submits) | | | | | | | |
| 3 | Create an AI chat, reopen it from history, delete it | | | | | | | |
| 4 | Open `/messages`, a conversation and the AI page: no footer; legal links still reachable from the menu | | | | | | | |
| 5 | Switch every colour theme (Default, Ocean, Savanna, Forest, Sunset, High contrast) in light and dark; reload and check there is no flash of the wrong theme | | | | | | | |
| 6 | Replay the New Year celebration with the admin preview; try it with the colour themes | | | | | | | |
| 7 | Voice search in English and Kiswahili; deny the microphone once and read the message | | | | | | | |
| 8 | Record a chat voice note | | | | | | | |
| 9 | An AI reply with lists and prices ("Tsh 15,000/month", "/orders") shows no stray symbols | | | | | | | |
| 10 | Swipe through a product with several photos and a video in the feed | | | | | | | |

## Theme-specific checks
- Chat bubbles (mine and theirs), badges and buttons readable in every theme.
- Holiday decorations and the celebration overlay look right in every theme.
- Data Saver on: nothing animated, theme still applies.
- Account page: changing the mode saves to the profile; changing the colour theme is per device.

## Headers and CSP
Render Static Sites ignore `frontend/public/_headers`. Any header change must also be pasted in the Render dashboard (Static Site, Settings, Headers) and confirmed in the browser Network tab, response headers of the HTML document. `theme-boot.js` needs no CSP change (same origin script).
