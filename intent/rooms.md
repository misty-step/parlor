# Gather friends and keep the room going

1. **US-001 · Open and join a room without an account**

   As a host or guest, I can gather friends without an account, payment, or social
   identity requirement.

   1. Creating a room with valid identity proof and a valid name returns an open room,
      its host identity, the first seat, and a code unique among open rooms. Guest
      proof comes from the game's trusted issuer, not from room creation itself.
   2. Codes contain four characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`.
      Trim surrounding whitespace, then require four ASCII letters or digits before
      uppercasing and checking the alphabet. Names are compatibility
      normalized, trimmed, and internal whitespace collapsed; the result must contain
      1–24 Unicode code points. Invalid names and codes are rejected.
   3. Joining an open room with valid proof allocates its lowest free seat. Retrying
      an existing membership preserves identity, seat, and first eligible cycle,
      optionally updating its name. It creates no duplicate membership.
   4. A room holds at most twelve members. A newcomer to a full room receives
      `ROOM_FULL`; an existing member may still retry. A closed or unknown code
      returns `ROOM_NOT_OPEN`. Closed codes may later identify a different open room.
   5. Missing identity proof in a guest-only game, or malformed, tampered, expired,
      or wrong-audience guest proof, cannot authorize room access. Supplying invalid
      guest proof does not fall back to another signed-in identity. Authenticated
      identities from different issuers remain distinct even with the same subject.
   6. A player may host four open rooms and hold sixteen open memberships. Closed
      rooms/memberships do not consume these quotas. New joins allow ten attempts
      per sixty-second window. After name and identity validation, each new-join code
      submission consumes an attempt: invalid codes, closed/unknown/full rooms,
      membership-quota rejections, and successful joins all count. Known-member
      retries and rejected display names do not. Exceeding limits reports a rate-limit
      failure without deleting history.
   7. Room state is available only to members and identifies the viewer, host,
      members' names/seats/time facts, and any active match and frozen participants.
      It is not a projection of the game's private answers or scoring rules.

2. **US-002 · Freeze who is playing once a match starts**

   As a player, I can trust that a late arrival or reconnect cannot rewrite who was
   playing, and that a rematch starts a genuinely new cycle.

   1. A default start requires an open room and a current member who is also the
      recorded host. A departed host cannot start while a handoff is pending.
      There must be no active match and enough eligible present members. Bounds must
      satisfy 1 ≤ minimum ≤ maximum ≤ 12; the default integration requires 2–12.
      Selection is ordered by seat and freezes player identities and seats.
   2. A mid-match newcomer joins the room but not that match's frozen lineup. They
      become eligible in the next cycle, still subject to presence and player bounds.
      Rejoining cannot replace an earlier participant or change the frozen record.
   3. Default non-host start fails with `HOST_REQUIRED`. A trusted game may explicitly
      allow member starts or include eligible-but-away members; outsiders, closed
      rooms, invalid bounds, and active-match guards remain rejected. Clients cannot
      submit an authoritative participant list or select these trusted exceptions.
   4. Duplicate/concurrent starts produce at most one active match. Another begin
      returns `MATCH_ALREADY_ACTIVE`, or `MATCH_NOT_ACTIVE` if the existing match's
      deadline has elapsed and maintenance has not yet terminalized it.
   5. Completion and abandonment are terminal, preserve match identity and cycle,
      and record their end time; times before start are rejected. A rematch creates
      a new identity and a cycle above the room's prior cycles, without resetting the
      room. Finished/abandoned matches reject further active-match commands.
   6. Games can commit start/finish and their game state together: a failed transition
      must not leave partial scores or a half-initialized match. Lifecycle validation
      is not game authorization. Games must separately authorize actors, frozen
      participation, phases, commands, and viewer-safe information.

3. **US-003 · Keep the room going when the host drops**

   As a player, I want hosting to transfer or the room to close deliberately rather
   than leave the party stuck on a missing phone.

   1. When the last member leaves an active match, that match becomes abandoned for
      `everyone-away` before the room closes, in the same operation. If only late
      spectators remain after all frozen participants leave, the match is abandoned
      and the remaining room can acquire a host without the former participant limit.
   2. Heartbeat or leave repairs a departed or host-stale host. It chooses the lowest
      seat among non-host-stale remaining candidates, breaking ties by player identity.
      During an active match, only frozen participants still in the room may inherit
      hosting. Emergency migration is allowed even above the new host's room quota.
   3. A non-host cannot close a room (`HOST_REQUIRED`). Host closure abandons an active
      match for `host-ended` atomically with marking the room and memberships closed.
      It does not silently erase past matches to recover capacity.
   4. If no eligible replacement exists, hosting is not fabricated. A later heartbeat
      or leave can heal it; there is no promise of background host transfer while all
      clients are disconnected. A deliberate leave removes membership; a later rejoin
      does not guarantee the former seat or current-match authority.

***

5. **US-005 · Retain and renew guest identity safely**

   As a guest, I can keep playing when my short-lived access proof needs renewal,
   without silently becoming a new player.

   1. Trusted issuance returns opaque proof with an expiry and guest/session identity.
      Default access lifetime is fifteen minutes; supported configured lifetimes are
      positive and at most twenty-four hours. Verification rejects an unknown signing
      key, altered proof, wrong audience, expiry at or before now, invalid lifetime,
      or issuance more than the allowed clock skew into the future (default thirty
      seconds). Retained verification keys permit deliberate key rotation.
   2. One browser credential owner deduplicates simultaneous acquisition. Valid proof
      is reused. Missing or corrupt persisted records are unavailable, never treated
      as authenticated identity. A storage failure leaves valid proof usable in
      memory and exposes the persistence error.
   3. With automatic acquisition enabled, renewal is attempted before expiry, no more
      than thirty seconds early. At expiry, authenticated callers see no usable
      credential even while renewal is pending. Retained expired proof is sent only
      to the trusted issuer for recovery, not used to authorize game commands.
   4. Issuer failure is visible and suspends automatic retries until an explicit
      successful retry. Retained proof is not erased or exchanged for a new guest.
      Clearing credentials cancels pending results and suspends automatic acquisition;
      a late result cannot revive the cleared identity. Stopping cancels automatic
      work without intentionally erasing retained proof.
   5. The bundled First Tap issuer accepts only its exact configured origin and a
      bounded JSON acquire/refresh request. Wrong origin returns
      `403 SAME_ORIGIN_REQUIRED` with no cookie. A fresh acquire establishes signed
      continuity; a valid continuity cookie renews the same guest with a new access
      session. Refresh without continuity returns `401 GUEST_CONTINUITY_REQUIRED`;
      invalid/expired continuity returns `401 GUEST_CONTINUITY_INVALID`.
   6. First Tap continuity lasts thirty days, is not extended by access renewal, and
      uses an HttpOnly, SameSite=Lax cookie, Secure in production. A client-selected
      guest ID or access token alone cannot recover that identity. Refresh/rejoin
      with intact continuity preserves the player and existing seat; it does not
      automatically navigate into the room. Other games own their recovery policy.

6. **US-006 · Reflect presence and pause heartbeats in the background**

   As a player, I can distinguish recent presence from absence without a hidden tab
   pretending to remain at the table.

   1. Presence uses the latest heartbeat, or join time until the first heartbeat:
      age up to thirty seconds is `present`, over thirty through forty-five is
      `away`, and over forty-five is `stale`. Future evidence has zero age. Host-stale
      is separate: evidence must be more than sixty seconds old. The thirty-second
      present window allows one extra fifteen-second send interval for scheduling or
      network delay. Initial starts and rematches refresh the calling actor's
      presence at start time without moving timestamps backwards, and apply that same
      thirty-second window to remote peers; peer evidence older than thirty seconds
      is excluded by default.
      A deliberate leave removes membership immediately. A connection alone cannot
      guarantee inclusion through an unbounded delay or partition.
   2. Time facts let a client age an unchanged roster locally. An authorized heartbeat
      records presence and may repair hosting; nonmembers cannot use it to inspect
      room presence. Backwards heartbeat timestamps are rejected.
   3. Starting visible heartbeat work sends immediately, then every fifteen seconds
      by default. Hidden documents pause scheduled sends; becoming visible requests
      an immediate beat. Repeated starts add no duplicate timers/listeners. Sends do
      not overlap; an immediate request during a send is queued behind it.
   4. Transport failure exposes `degraded` with a failure time; a successful send
      returns to `running`, records success, and clears the failure. Stopping removes
      owned timers/listeners and ignores stale completion from the stopped lifecycle.

7. **US-007 · End abandoned or overlong matches without losing history**

   As a game operator, I can retire stuck matches while preserving past play and
   allowing deliberately untimed games.

   1. By default a match reaches its hard deadline thirty minutes after start.
      Commands and completion reject with `MATCH_NOT_ACTIVE` at that boundary,
      before maintenance runs; one millisecond before it remains playable.
   2. A trusted start may opt out of that cap. The opt-out survives room projections
      and completion; an untimed match with present participants remains active past
      thirty minutes. It does not opt out of game-owned phase limits or abandonment.
   3. Maintenance marks an active match abandoned for `hard-deadline` when capped and
      expired; otherwise `everyone-away` when none of its frozen participants still
      has a room membership with presence evidence at most ten minutes old. A late
      spectator does not keep the old match alive. At exactly ten minutes, evidence
      still counts; beyond it, it does not. Hard expiry takes precedence.
   4. Maintenance processes bounded pages, at most one hundred matches per page,
      returning scanned/abandoned counts and continuation state. Callers must follow
      every continuation, even when the current page abandons zero matches. Recurring
      maintenance and continuation scheduling belong to the game integration.
   5. Sweeping terminalizes envelopes, not rooms or game history, and does not migrate
      hosts. Optional game cleanup participates in the same operation: cleanup failure
      rolls back the whole page, rather than leaving mismatched outcomes.
