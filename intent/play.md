# Play on a phone and learn from the examples

8. **US-008 · Keep the screen awake without making it a requirement**

   As a player, I can request an awake screen during play without losing the game
   when my browser cannot grant it.

   1. Enabling wake lock in a supported visible document requests a screen lock and
      exposes acquiring/active state. Repeated starts do not create overlapping locks.
   2. Hidden state pauses the enhancement; returning visible releases any retained
      old lock and requests a fresh one while still enabled. A browser release while
      visible is exposed as `released`, allowing an explicit retry.
   3. Missing capability is `unsupported`. A denied request or failed release is
      `unavailable` with its failure reason, not an exception that prevents play.
      Stopping disables reacquisition and releases a lock, including one granted late.

9. **US-009 · Control optional audio feedback**

   As a player, I can hear interaction/game cues, mute them, and retain my preference.

   1. Semantic cues cover input, joins/leaves, start, reveal, turn, countdown, errors,
      wins, stale hosts, and migration. Games may choose cue sounds or play a raw sound;
      cues do not decide game outcomes.
   2. Audio defaults enabled at full volume unless configured or a valid saved
      preference exists. Muting suppresses controller playback. Toggle returns the new
      enabled state; volume is clamped to 0–1, with nonfinite input using full volume.
   3. Enabled/volume changes notify consumers and persist when storage is available.
      Storage failure does not block preference changes. Unsupported, muted, or
      browser-suspended audio must not gate game commands; audibility is not promised
      before browser permission/user interaction.

10. **US-010 · Enter codes, share invitations, and recognize room state**

    As a phone or keyboard user, I have reusable controls that expose their meaning
    without relying solely on color or sound.

    1. Room-code entry is one labeled controlled field. Typing and pasting discard
       non-ASCII characters before uppercasing, then filter to the room alphabet
       in US-001 and truncate to four characters;
       `a!b2c` becomes `AB2C`. Paste replaces the selected range. Completing a code or
       pressing Enter calls completion once for that unchanged code, not on every
       rerender; editing permits another completion. Disabled/read-only and associated
       description/error states remain available, with errors announced as alerts.
    2. A QR invitation encodes the supplied opaque value, has an image accessible name
       (default `QR code`), optional visible caption, and configurable size/colors.
       It does not mint credentials or promise that an unreachable URL works on phones.
    3. Connection status accepts connected, connecting, disconnected, offline, and error,
       defaulting respectively to `Connected`, `Connecting`, `Disconnected`, `Offline`,
       and `Connection error`. Changes are politely announced; connecting is busy.
       Callers may supply a label and details; the control does not detect transport.
    4. Twelve seats have stable distinct avatar descriptors using shapes and colors.
       A badge shows a name's first letter/digit or `?`, offers an accessible image name
       with explicit label precedence, and can be decorative/hidden when adjacent text
       already names the player. Seat identity does not depend on a color alone.

11. **US-011 · Distinguish a real game from a local rehearsal**

    As a game maker, I can run a complete multiplayer example and understand what its
    verification does and does not establish.

    1. A fresh checkout supports both examples without an existing backend account.
       The playground starts after installation. First Tap can be typechecked offline
       and played with an anonymous local backend.
       First Tap lets a host create, guests join, and at least two present players
       start. Each frozen participant can tap; a late joiner watches without a tap
       action. The first eligible tap accepted by the server wins for every client;
       racing later commands cannot replace the winner. This is server-arrival order,
       not a claim about physical reaction speed.
    2. The host starts a fresh rematch in the same room. Present eligible late joiners
       can then play. Guests can inspect their player/seat, refresh and rejoin, invite
       through a room link/QR, leave, or as host confirm closure for everyone. A failed
       clipboard copy offers manual selection. Connection loss disables tapping until
       the live connection returns; optional wake lock/audio do not block play.
    3. The separate playground is labeled a local rehearsal. Its ordered create/join,
       frozen lineup, queued spectator, host-stale/migration, and completion/rematch
       sequence exposes state and an event ledger. A newly created room waits for a
       second player before presenting the lineup as ready. Between matches, show
       everyone in the room again. One action advances the walkthrough. Other moves
       are available to try, and the local rehearsal can start over after the
       rematch. Invalid or out-of-order moves
       show a failure without changing room state. It does not issue trusted guest
       credentials or communicate with a shared game backend.
