# Game catalog

[`games.json`](../../apps/site/src/data/games.json) owns the advertised games. Link only games whose public page opens without signing in and whose linked source uses Parlor. Review both when changing the list.

`pnpm check:gallery-links` requests each canonical HTTPS URL directly. A redirect fails even if the destination returns 200. A successful response establishes reachability only. Confirm the game and its entry controls in a browser.
