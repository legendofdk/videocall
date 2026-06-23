"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./join-screen.module.css";

const DEFAULT_ROOM = "main-room";
const SESSION_NAME_KEY = "videocall-display-name";

export function JoinScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [roomId, setRoomId] = useState(DEFAULT_ROOM);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = name.trim();
    const trimmedRoomId = roomId.trim().toLowerCase() || DEFAULT_ROOM;

    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }

    sessionStorage.setItem(SESSION_NAME_KEY, trimmedName);
    router.push(`/room/${encodeURIComponent(trimmedRoomId)}`);
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <p className={styles.eyebrow}>Basic Video Room</p>
        <h1>Join the call</h1>
        <p className={styles.description}>
          Enter your name and room ID. After that, we will take you to a clean
          video-only call screen.
        </p>

        <form className={styles.form} onSubmit={handleSubmit}>
          <label className={styles.field}>
            <span>Your name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nguyen Van A"
              maxLength={24}
            />
          </label>

          <label className={styles.field}>
            <span>Room ID</span>
            <input
              value={roomId}
              onChange={(event) => setRoomId(event.target.value)}
              placeholder={DEFAULT_ROOM}
              maxLength={24}
            />
          </label>

          <button className={styles.primaryButton} type="submit">
            Join room
          </button>
        </form>

        {error ? <p className={styles.error}>{error}</p> : null}
      </section>
    </main>
  );
}
