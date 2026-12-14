import { HOST_STALE_AFTER_MS, isHostStale } from "@parlor/core";
import { describe, expect, it } from "vitest";
import {
  applyLifecycleAction,
  createInitialLifecycle,
  getActiveMatch,
  getActiveParticipants,
  getCurrentHost,
  getMember,
  getNextAction,
  type LifecycleAction,
  type LifecycleState,
} from "./lifecycle";

function run(state: LifecycleState, action: LifecycleAction): LifecycleState {
  const result = applyLifecycleAction(state, action);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
}

describe("local lifecycle model", () => {
  it("accepts only the next move at each stage and keeps failed attempts out of the ledger", () => {
    const moves = [
      "create-room",
      "add-second-player",
      "start-cycle-one",
      "add-late-spectator",
      "make-host-stale",
      "migrate-host",
      "complete-match",
      "begin-cycle-two",
    ] as const;
    let state = createInitialLifecycle();
    for (let index = 0; index <= moves.length; index++) {
      const next = moves[index] ?? null;
      expect(getNextAction(state)).toBe(next);
      expect(state.events.map((event) => event.action)).toEqual(moves.slice(0, index));
      for (const action of moves) {
        if (action === next) continue;
        const result = applyLifecycleAction(state, action);
        if (result.ok) throw new Error(`Unexpectedly accepted ${action} at step ${index}`);
        expect(result.error).toMatchObject({ code: "wrong-order", nextAction: next });
        expect(result.state).toEqual({ ...state, lastError: result.error });
        state = result.state;
      }
      if (next) {
        state = run(state, next);
        expect(state.lastError).toBeNull();
      }
    }
  });

  it("keeps a late spectator out of cycle one and seats them in cycle two", () => {
    let state = createInitialLifecycle();
    state = run(state, "create-room");
    state = run(state, "add-second-player");
    state = run(state, "start-cycle-one");
    state = run(state, "add-late-spectator");

    expect(getActiveMatch(state)?.cycle).toBe(1);
    expect(getActiveParticipants(state).map((participant) => participant.playerId)).toEqual([
      "player-host",
      "player-second",
    ]);
    expect(getMember(state, "player-spectator")?.eligibleFromCycle).toBe(2);

    state = run(state, "make-host-stale");
    const staleHost = getMember(state, "player-host");
    expect(staleHost).toBeDefined();
    if (staleHost === undefined) return;
    expect(isHostStale(staleHost, state.clock)).toBe(true);
    expect(state.clock - (staleHost.lastSeenAt ?? staleHost.joinedAt)).toBeGreaterThan(
      HOST_STALE_AFTER_MS,
    );

    state = run(state, "migrate-host");
    expect(getCurrentHost(state)?.displayName).toBe("Bea");
    state = run(state, "complete-match");
    expect(getActiveMatch(state)).toBeUndefined();

    state = run(state, "begin-cycle-two");
    expect(getActiveMatch(state)?.cycle).toBe(2);
    expect(getActiveParticipants(state).map((participant) => participant.playerId)).toContain(
      "player-spectator",
    );
    expect(getActiveParticipants(state).map((participant) => participant.seatIndex)).toContain(2);
  });
});
