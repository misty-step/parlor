import { useState, type CSSProperties } from "react";
import { MAX_SEATS, avatarForSeat, isHostStale, type RoomMember } from "@parlor/core";
import { useAudio } from "@parlor/react";
import {
  STEPS,
  applyLifecycleAction,
  createInitialLifecycle,
  getActiveMatch,
  getActiveParticipants,
  getCurrentHost,
  getMember,
} from "./lifecycle";
import "./styles.css";

const SEAT_POSITIONS = [
  { left: "50%", top: "-3%" },
  { left: "68%", top: "1%" },
  { left: "85%", top: "16%" },
  { left: "98%", top: "39%" },
  { left: "95%", top: "66%" },
  { left: "79%", top: "88%" },
  { left: "62%", top: "101%" },
  { left: "38%", top: "101%" },
  { left: "21%", top: "88%" },
  { left: "5%", top: "66%" },
  { left: "2%", top: "39%" },
  { left: "15%", top: "16%" },
] as const;

export function App() {
  const audio = useAudio();
  const [state, setState] = useState(createInitialLifecycle);
  const completedSteps = state.events.length;
  const latest = state.events.at(-1);
  const next = STEPS[completedSteps];
  const activeMatch = getActiveMatch(state);
  const currentHost = getCurrentHost(state);
  const lineup = activeMatch ? getActiveParticipants(state) : state.members;
  const spectator = state.members.find((member) => member.eligibleFromCycle > 1);
  const seated = activeMatch && lineup.some((member) => member.playerId === spectator?.playerId);

  function handleAction(step: (typeof STEPS)[number]) {
    const result = applyLifecycleAction(state, step.action);
    setState(result.state);
    audio.play(result.ok ? step.cue : "error");
  }

  return (
    <div className="app-shell" data-testid="playground">
      <header className="site-header">
        <div className="header-copy">
          <p className="wordmark">Parlor · Local rehearsal</p>
          <h1>One room, two matches</h1>
        </div>
        <div className="header-controls">
          <button
            type="button"
            className={`sound-toggle${audio.enabled ? " sound-toggle--active" : ""}`}
            data-testid="sound-toggle"
            onClick={audio.toggleMuted}
            aria-label={audio.enabled ? "Mute sounds" : "Unmute sounds"}
            title={audio.enabled ? "Sound on (click to mute)" : "Muted (click to unmute)"}
          >
            <span>{audio.enabled ? "Sound on" : "Muted"}</span>
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="table-panel" aria-labelledby="table-heading">
          <div className="room-ribbon">
            <div>
              <p className="section-kicker">Room code</p>
              <p className="room-code" data-testid="room-code">
                {state.room?.code ?? "----"}
              </p>
            </div>
            <div className="room-facts">
              <p>
                <span className="fact-label">Match</span>
                <strong data-testid="cycle-number">{activeMatch?.cycle ?? "—"}</strong>
              </p>
              <p>
                <span className="fact-label">Host</span>
                <strong data-testid="current-host">{currentHost?.displayName ?? "—"}</strong>
              </p>
            </div>
          </div>

          <div className="table-heading-row">
            <h2 id="table-heading" data-testid="room-stage">
              {latest?.title ?? "Waiting for a room"}
            </h2>
            <span className="progress-count" data-testid="scenario-progress">
              {completedSteps}/{STEPS.length}
            </span>
          </div>

          <div
            className="table-stage"
            role="group"
            data-testid="table-stage"
            aria-label={`Parlor table, ${lineup.length} of ${MAX_SEATS} seats occupied`}
          >
            <div className="oval-table" data-testid="table">
              <div className="table-inlay" aria-hidden="true" />
              {SEAT_POSITIONS.map((position, index) => {
                const participant = lineup.find((candidate) => candidate.seatIndex === index);
                const occupant =
                  participant === undefined ? undefined : getMember(state, participant.playerId);
                return (
                  <div
                    className={`seat-slot${occupant === undefined ? "" : " seat-slot--occupied"}`}
                    role="group"
                    data-testid={`seat-${index + 1}`}
                    key={`seat-${index + 1}`}
                    style={
                      {
                        "--seat-left": position.left,
                        "--seat-top": position.top,
                      } as CSSProperties
                    }
                    aria-label={
                      occupant === undefined
                        ? `Seat ${index + 1}, open`
                        : `Seat ${index + 1}, ${occupant.displayName}`
                    }
                  >
                    {occupant === undefined ? (
                      <span className="open-seat" aria-hidden="true">
                        {index + 1}
                      </span>
                    ) : (
                      <PlayerToken
                        member={occupant}
                        arrived={occupant === spectator}
                        stale={isHostStale(occupant, state.clock)}
                      />
                    )}
                  </div>
                );
              })}
              <div className="table-center" data-testid="match-status">
                <strong>{activeMatch ? `Match ${activeMatch.cycle}` : "Open table"}</strong>
                <span>{lineup.length} at the table</span>
              </div>
            </div>
          </div>

          <div className="table-caption">
            <p aria-live="polite" data-testid="action-message">
              {latest?.detail ??
                "Give Ari the first seat, then see what happens when a friend joins late."}
            </p>
            {next ? (
              <button
                className="next-move"
                type="button"
                data-testid={next.action}
                data-cuelume-press
                data-cuelume-release
                onClick={() => handleAction(next)}
              >
                {next.label}
              </button>
            ) : (
              <button
                className="next-move"
                type="button"
                onClick={() => setState(createInitialLifecycle())}
              >
                Start over
              </button>
            )}
          </div>
          {spectator !== undefined && (
            <div
              className={`spectator-transfer spectator-transfer--${seated ? "seated" : "queued"}`}
              data-testid="queued-spectator"
              data-state={seated ? "seated" : "queued"}
            >
              <span className="transfer-glyph" aria-hidden="true">
                {seated ? "↗" : "→"}
              </span>
              <div>
                <strong>{spectator.displayName}</strong>
                <span>
                  {seated
                    ? "Joined the rematch in seat three"
                    : `Waiting for match ${spectator.eligibleFromCycle}`}
                </span>
              </div>
            </div>
          )}
        </section>

        <aside className="ledger-panel" aria-labelledby="ledger-heading" data-testid="event-ledger">
          <div className="panel-heading ledger-heading">
            <h2 id="ledger-heading">Room history</h2>
            <span className="ledger-count">
              {completedSteps} {completedSteps === 1 ? "move" : "moves"}
            </span>
          </div>
          {state.events.length === 0 ? (
            <p className="ledger-intro">
              Each move happens in this tab. No other players are connected.
            </p>
          ) : (
            <ol className="event-list">
              {state.events.map((event, index) => (
                <li className="event-item" data-testid={`event-${event.action}`} key={event.action}>
                  <span className="event-line" aria-hidden="true" />
                  <div className="event-number">{String(index + 1).padStart(2, "0")}</div>
                  <div className="event-copy">
                    <strong>{event.title}</strong>
                    <span>{event.detail}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className="ledger-footer">
            <span className={`status-dot status-dot--${activeMatch ? "active" : "quiet"}`} />
            <span data-testid="envelope-status">
              {activeMatch ? `Match ${activeMatch.cycle} in progress` : "No match in progress"}
            </span>
          </div>
          {next && (
            <details className="other-moves">
              <summary>Try another move</summary>
              <p className="ledger-intro">
                This rehearsal follows a fixed order. Other games can choose a different sequence.
              </p>
              {state.lastError && (
                <p className="failure-message" role="alert">
                  {state.lastError.message}
                </p>
              )}
              {STEPS.filter((step) => step !== next).map((step) => (
                <button
                  key={step.action}
                  type="button"
                  data-testid={step.action}
                  onClick={() => handleAction(step)}
                >
                  {step.label}
                </button>
              ))}
            </details>
          )}
        </aside>
      </main>
    </div>
  );
}

type PlayerTokenProps = {
  readonly member: RoomMember;
  readonly arrived: boolean;
  readonly stale: boolean;
};

function PlayerToken({ member, arrived, stale }: PlayerTokenProps) {
  const descriptor = avatarForSeat(member.seatIndex);
  return (
    <span
      className={`player-token player-token--${descriptor.shape}${arrived ? " player-token--arrived" : ""}${
        stale ? " player-token--stale" : ""
      }`}
      style={
        {
          "--avatar-bg": descriptor.background,
          "--avatar-fg": descriptor.foreground,
        } as CSSProperties
      }
      data-avatar-key={descriptor.key}
      data-player-id={member.playerId}
      data-shape={descriptor.shape}
      data-testid={`player-${member.playerId.slice("player-".length)}`}
      title={`${member.displayName}${stale ? " (away)" : ""}`}
    >
      <span className="player-avatar" aria-hidden="true">
        {member.displayName.slice(0, 1)}
      </span>
      <span className="player-name">{member.displayName}</span>
      {stale && <span className="stale-flag">away</span>}
    </span>
  );
}
