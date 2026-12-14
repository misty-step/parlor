import {
  DisplayName,
  HOST_STALE_AFTER_MS,
  MAX_SEATS,
  MatchId,
  PlayerId,
  RoomCode,
  RoomId,
  TimestampMs,
  allocateSeat,
  completeMatchEnvelope,
  decideBeginMatch,
  isHostStale,
  nextCycle,
  selectNextHost,
  type MatchEnvelope,
  type MatchParticipant,
  type Room,
  type RoomMember,
} from "@parlor/core";

// The ledger stores completed steps. Its length selects the next move.
export const STEPS = [
  {
    action: "create-room",
    playerId: PlayerId.make("player-host"),
    displayName: DisplayName.make("Ari"),
    label: "Create room",
    cue: "join",
    title: "Room is open",
    detail: "Ari has the first seat. The room needs one more player.",
  },
  {
    action: "add-second-player",
    playerId: PlayerId.make("player-second"),
    displayName: DisplayName.make("Bea"),
    label: "Add Bea",
    cue: "join",
    title: "Ready to play",
    detail: "Ari and Bea are both here. The host can start the match.",
  },
  {
    action: "start-cycle-one",
    label: "Start the first match",
    cue: "start",
    title: "First match started",
    detail: "Ari and Bea are playing. Anyone who joins now can watch.",
  },
  {
    action: "add-late-spectator",
    playerId: PlayerId.make("player-spectator"),
    displayName: DisplayName.make("Cal"),
    label: "Let Cal join late",
    cue: "join",
    title: "Cal is watching",
    detail: "Cal has a place in the room and will play in the next match.",
  },
  {
    action: "make-host-stale",
    label: "Take Ari offline",
    cue: "stale",
    title: "Host is away",
    detail: "Ari stopped checking in. A player in this match can take over.",
  },
  {
    action: "migrate-host",
    label: "Pass hosting to Bea",
    cue: "migrate",
    title: "Bea is hosting",
    detail: "Bea is next in seat order. Cal is still watching.",
  },
  {
    action: "complete-match",
    label: "Finish the match",
    cue: "win",
    title: "First match finished",
    detail: "Cal has a seat. Bea can start a rematch with the same code.",
  },
  {
    action: "begin-cycle-two",
    label: "Start the rematch",
    cue: "start",
    title: "Rematch started",
    detail: "Bea and Cal are playing. Ari is still in the room, but away.",
  },
] as const;

type Step = (typeof STEPS)[number];
export type LifecycleAction = Step["action"];

type LifecycleFailure = {
  readonly code: "wrong-order" | "policy";
  readonly message: string;
  readonly nextAction: LifecycleAction | null;
};

export type LifecycleState = {
  readonly clock: TimestampMs;
  readonly room: Room | null;
  readonly members: readonly RoomMember[];
  readonly matches: readonly MatchEnvelope[];
  readonly participants: readonly MatchParticipant[];
  readonly events: readonly Step[];
  readonly lastError: LifecycleFailure | null;
};

type LifecycleResult =
  | { readonly ok: true; readonly state: LifecycleState }
  | { readonly ok: false; readonly state: LifecycleState; readonly error: LifecycleFailure };

export function createInitialLifecycle(): LifecycleState {
  return {
    clock: TimestampMs.make(1_735_689_600_000),
    room: null,
    members: [],
    matches: [],
    participants: [],
    events: [],
    lastError: null,
  };
}

export function getActiveMatch(state: LifecycleState) {
  return state.matches.find((match) => match.status === "active");
}

export function getMember(state: LifecycleState, playerId: string) {
  return state.members.find((member) => member.playerId === playerId);
}

export function getCurrentHost(state: LifecycleState) {
  return state.room && getMember(state, state.room.hostPlayerId);
}

export function getActiveParticipants(state: LifecycleState) {
  const match = getActiveMatch(state);
  return state.participants.filter((participant) => participant.matchId === match?.id);
}

export function getNextAction(state: LifecycleState) {
  return STEPS[state.events.length]?.action ?? null;
}

export function applyLifecycleAction(
  state: LifecycleState,
  action: LifecycleAction,
): LifecycleResult {
  const step = STEPS[state.events.length];
  function fail(message: string, code: LifecycleFailure["code"] = "policy"): LifecycleResult {
    const error = { code, message, nextAction: getNextAction(state) };
    return { ok: false, state: { ...state, lastError: error }, error };
  }

  if (step?.action !== action) {
    const attempted = STEPS.findIndex((move) => move.action === action);
    return fail(
      step
        ? `That’s step ${attempted + 1}. You’re on step ${state.events.length + 1}.`
        : "The rehearsal is complete.",
      "wrong-order",
    );
  }

  const elapsed = action === "make-host-stale" ? HOST_STALE_AFTER_MS + 1 : 1_000;
  const clock = TimestampMs.make(state.clock + elapsed);
  let { room, members, matches, participants } = state;
  if (step.action === "create-room") {
    room = {
      id: RoomId.make("room-local"),
      code: RoomCode.make("B7Q2"),
      hostPlayerId: step.playerId,
      createdAt: clock,
    };
  }
  if (!room) return fail("Open a room first.");

  switch (step.action) {
    case "create-room":
    case "add-second-player":
    case "add-late-spectator": {
      const seat = allocateSeat(members.map((member) => member.seatIndex));
      const cycle = nextCycle({ matches });
      if (!seat.ok) return fail("No seat is available.");
      if (!cycle.ok) return fail(cycle.error.message);
      const member: RoomMember = {
        roomId: room.id,
        playerId: step.playerId,
        displayName: step.displayName,
        seatIndex: seat.value,
        joinedAt: clock,
        eligibleFromCycle: cycle.value,
        lastSeenAt: clock,
      };
      members = [...members, member];
      break;
    }
    case "start-cycle-one":
    case "begin-cycle-two": {
      const start = decideBeginMatch({
        room,
        actorPlayerId: room.hostPlayerId,
        matchId: MatchId.make(`match-${matches.length + 1}`),
        members,
        matches,
        now: clock,
        minPlayers: 2,
        maxPlayers: MAX_SEATS,
      });
      if (!start.ok) return fail(`Could not start the match (${start.error._tag}).`);
      matches = [...matches, start.value.envelope];
      participants = [...participants, ...start.value.participants];
      break;
    }
    case "make-host-stale": {
      const hostId = room.hostPlayerId;
      members = members.map((member) =>
        member.playerId === hostId ? member : { ...member, lastSeenAt: clock },
      );
      break;
    }
    case "migrate-host": {
      const host = getCurrentHost(state);
      if (!host || !isHostStale(host, clock)) return fail("The host is still here.");
      const candidate = selectNextHost({
        members,
        participants: getActiveParticipants(state),
        now: clock,
      });
      if (!candidate.ok) return fail(candidate.error.message);
      room = { ...room, hostPlayerId: candidate.value.playerId };
      break;
    }
    case "complete-match": {
      const match = getActiveMatch(state);
      if (!match) return fail("There is no match to finish.");
      const end = completeMatchEnvelope({ match, completedAt: clock });
      if (!end.ok) return fail(`Could not finish the match (${end.error._tag}).`);
      matches = matches.map((previous) => (previous.id === match.id ? end.value : previous));
      break;
    }
  }
  return {
    ok: true,
    state: {
      clock,
      room,
      members,
      matches,
      participants,
      events: [...state.events, step],
      lastError: null,
    },
  };
}
