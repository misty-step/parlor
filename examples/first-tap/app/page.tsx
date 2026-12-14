"use client";

import { normalizeDisplayName, ROOM_CODE_LENGTH } from "@parlor/core";
import { RoomCodeInput, normalizeRoomCode, useAudio, useGuestCredential } from "@parlor/react";
import { useMutation } from "convex/react";
import { useRef, useState, useSyncExternalStore } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { errorMessage } from "./error-message";
import { issueGuest } from "./guest-issuer";
import { RoomBoundary } from "./room-boundary";
import { RoomView } from "./room-view";

function subscribeToNavigation(notify: () => void) {
  window.addEventListener("popstate", notify);
  return () => window.removeEventListener("popstate", notify);
}

function subscribeToStorage(notify: () => void) {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
}

function getInviteCode() {
  return normalizeRoomCode(new URLSearchParams(window.location.search).get("room") ?? "");
}

function getRememberedName() {
  try {
    return sessionStorage.getItem("first-tap:name") ?? "";
  } catch {
    return "";
  }
}

function getServerValue() {
  return "";
}

export default function Page() {
  const guest = useGuestCredential({ issuer: issueGuest, autoAcquire: true, storage: null });
  // Keep room selection outside credential-gated queries. Even an expired token
  // or failed renewal must not discard the room or manufacture a new identity.
  const [room, setRoom] = useState<{ id: Id<"rooms">; joinUrl: string } | null>(null);
  const rememberedName = useSyncExternalStore(
    subscribeToStorage,
    getRememberedName,
    getServerValue,
  );
  const inviteCode = useSyncExternalStore(subscribeToNavigation, getInviteCode, getServerValue);
  const [editedName, setDisplayName] = useState<string>();
  const [editedCode, setCode] = useState<string>();
  const displayName = editedName ?? rememberedName;
  const code = editedCode ?? inviteCode;
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const createRoom = useMutation(api.rooms.createRoom);
  const joinRoom = useMutation(api.rooms.joinRoom);
  const audio = useAudio();
  const name = normalizeDisplayName(displayName);
  const entryDisabled = !guest.credential || busy !== null || !name.ok;

  async function enter(mode: "create" | "join") {
    if (inFlight.current || !guest.credential || !name.ok) return;
    inFlight.current = true;
    setBusy(mode);
    setError("");
    try {
      const args = { displayName: name.value, guestToken: guest.credential };
      const result = mode === "create" ? await createRoom(args) : await joinRoom({ ...args, code });
      if (!("roomId" in result)) throw new Error(result.code);
      const url = new URL(window.location.href);
      url.search = new URLSearchParams({ room: result.code }).toString();
      url.hash = "";
      window.history.replaceState(null, "", url);
      setRoom({ id: result.roomId, joinUrl: url.href });
      try {
        sessionStorage.setItem("first-tap:name", name.value);
      } catch {
        // Losing the remembered display name must not block joining a room.
      }
      audio.play("join");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function exit() {
    setRoom(null);
    setCode("");
    setError("");
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    window.history.replaceState(null, "", url);
  }

  return (
    <main className="shell">
      <header className="app-header">
        <div>
          <h1>First Tap</h1>
          <p>First tap to reach the server wins.</p>
        </div>
        <button
          type="button"
          className="sound-toggle secondary"
          aria-pressed={audio.enabled}
          onClick={() => {
            if (audio.toggleMuted()) audio.play("ready");
          }}
        >
          Sound {audio.enabled ? "on" : "off"}
        </button>
      </header>

      {room ? (
        guest.credential ? (
          <RoomBoundary credential={guest.credential} onExit={exit}>
            <RoomView
              roomId={room.id}
              guestToken={guest.credential}
              joinUrl={room.joinUrl}
              onExit={exit}
            />
          </RoomBoundary>
        ) : (
          <section className="panel" aria-busy={guest.loading}>
            <h2>Keeping your place</h2>
            <p role="status">
              {guest.loading
                ? "Renewing guest access…"
                : "Renew guest access below to reconnect to your selected room."}
            </p>
          </section>
        )
      ) : (
        <section className="panel lobby" aria-labelledby="lobby-heading">
          <h2 id="lobby-heading">Play with friends</h2>
          {!guest.credential && (
            <p role="status">
              {guest.loading
                ? "Getting guest access…"
                : "Guest access is needed before you can join. Use the controls below to retry."}
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (code.length === ROOM_CODE_LENGTH) void enter("join");
            }}
            aria-busy={busy !== null}
          >
            <label htmlFor="display-name">Your name</label>
            <input
              id="display-name"
              name="displayName"
              autoComplete="nickname"
              value={displayName}
              maxLength={48}
              required
              disabled={busy !== null}
              aria-describedby="name-help"
              onChange={(event) => setDisplayName(event.currentTarget.value)}
            />
            <p className="hint" id="name-help" role="status">
              {displayName.trim() && !name.ok
                ? "Use a name between 1 and 24 characters."
                : "Rejoin from this browser to keep your seat."}
            </p>
            <div className="join-form">
              <RoomCodeInput
                value={code}
                onChange={setCode}
                label="Room code"
                disabled={busy !== null}
                sound={audio.enabled}
              />
              <button type="submit" disabled={entryDisabled || code.length !== ROOM_CODE_LENGTH}>
                {busy === "join" ? "Joining…" : "Join room"}
              </button>
            </div>
            <button
              type="button"
              className="secondary"
              disabled={entryDisabled}
              onClick={() => void enter("create")}
            >
              {busy === "create" ? "Creating…" : "Create room"}
            </button>
          </form>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="hint">
            Playing on one computer? Open a private window for the second player.
          </p>
        </section>
      )}

      <details className="guest-tools" open={guest.error !== null || !guest.credential}>
        <summary>Guest access</summary>
        {guest.error !== null && (
          <p className="error" role="alert">
            {errorMessage(guest.error)}
          </p>
        )}
        <p className="hint">
          A signed cookie keeps your seat when you refresh. Renewing access keeps the same player.
        </p>
        <button
          type="button"
          className="secondary"
          disabled={guest.loading}
          onClick={() => {
            // The hook retains the error and old proof; never clear identity on failure.
            const request = guest.expiresAt === null ? guest.acquire() : guest.refresh();
            void request.catch(() => {});
          }}
        >
          {guest.loading
            ? "Getting guest access…"
            : guest.credential
              ? "Renew guest access"
              : "Retry guest access"}
        </button>
      </details>
      <footer className="app-footer">
        <a href="https://github.com/misty-step/parlor/tree/master/examples/first-tap">
          View the example source
        </a>
      </footer>
    </main>
  );
}
