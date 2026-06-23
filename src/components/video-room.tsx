"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient, RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import styles from "./video-room.module.css";

const MAX_PARTICIPANTS = 4;
const SESSION_NAME_KEY = "videocall-display-name";
const SIGNAL_EVENT = "signal";
const STUN_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

type SignalPayload =
  | { type: "ready"; from: string; name: string }
  | { type: "offer"; from: string; to: string; sdp: RTCSessionDescriptionInit; name: string }
  | { type: "answer"; from: string; to: string; sdp: RTCSessionDescriptionInit; name: string }
  | { type: "ice"; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: "leave"; from: string; name: string };

type Participant = {
  id: string;
  name: string;
  stream: MediaStream | null;
  isLocal: boolean;
};

type PresenceEntry = {
  name: string;
  joinedAt: string;
};

type PeerRecord = {
  pc: RTCPeerConnection;
  makingOffer: boolean;
};

function randomId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return Math.random().toString(36).slice(2, 10);
}

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    return null;
  }

  return createClient(url, publishableKey, {
    auth: { persistSession: false },
  });
}

function VideoTile({
  participant,
  muted,
}: {
  participant: Participant;
  muted: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!videoRef.current) {
      return;
    }

    videoRef.current.srcObject = participant.stream;
  }, [participant.stream]);

  return (
    <article className={styles.tile}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={styles.video}
      />
      <div className={styles.tileFooter}>
        <span>{participant.name}</span>
        <span>{participant.isLocal ? "You" : "Guest"}</span>
      </div>
    </article>
  );
}

export function VideoRoom({ roomId }: { roomId: string }) {
  const router = useRouter();
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, PeerRecord>>(new Map());
  const participantIdRef = useRef("");
  const nameRef = useRef("");
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [presenceCount, setPresenceCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Connecting...");
  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [copiedState, setCopiedState] = useState<"idle" | "copied" | "failed">("idle");

  const isConfigured = useMemo(
    () =>
      Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      ),
    [],
  );

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return "";
    }

    return `${window.location.origin}/room/${encodeURIComponent(roomId)}`;
  }, [roomId]);

  async function leaveRoom() {
    const channel = channelRef.current;
    const supabase = supabaseRef.current;

    if (channel && participantIdRef.current) {
      await channel.send({
        type: "broadcast",
        event: SIGNAL_EVENT,
        payload: {
          type: "leave",
          from: participantIdRef.current,
          name: nameRef.current,
        } satisfies SignalPayload,
      });
    }

    peerConnectionsRef.current.forEach(({ pc }) => pc.close());
    peerConnectionsRef.current.clear();

    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;

    if (channel) {
      await channel.unsubscribe();
      channelRef.current = null;
    }

    if (supabase && channel) {
      supabase.removeChannel(channel);
    }

    participantIdRef.current = "";
    setParticipants([]);
    setPresenceCount(0);
  }

  function upsertParticipant(participant: Participant) {
    setParticipants((current) => {
      const next = current.filter((item) => item.id !== participant.id);
      next.push(participant);
      return next.sort((a, b) => Number(b.isLocal) - Number(a.isLocal));
    });
  }

  function removeParticipant(id: string) {
    setParticipants((current) => current.filter((item) => item.id !== id));
  }

  function closePeerConnection(id: string) {
    const record = peerConnectionsRef.current.get(id);
    if (!record) {
      return;
    }

    record.pc.close();
    peerConnectionsRef.current.delete(id);
    removeParticipant(id);
  }

  function syncLocalTrackState(kind: "audio" | "video", enabled: boolean) {
    localStreamRef.current?.getTracks().forEach((track) => {
      if (track.kind === kind) {
        track.enabled = enabled;
      }
    });
  }

  function toggleMicrophone() {
    setIsMicEnabled((current) => {
      const next = !current;
      syncLocalTrackState("audio", next);
      return next;
    });
  }

  function toggleCamera() {
    setIsCameraEnabled((current) => {
      const next = !current;
      syncLocalTrackState("video", next);
      return next;
    });
  }

  async function copyRoomLink() {
    if (!shareUrl) {
      setCopiedState("failed");
      return;
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedState("copied");
      window.setTimeout(() => {
        setCopiedState("idle");
      }, 2000);
    } catch {
      setCopiedState("failed");
    }
  }

  async function sendSignal(payload: SignalPayload) {
    if (!channelRef.current) {
      return;
    }

    await channelRef.current.send({
      type: "broadcast",
      event: SIGNAL_EVENT,
      payload,
    });
  }

  function createPeerConnection(remoteId: string, remoteName: string) {
    const existing = peerConnectionsRef.current.get(remoteId);
    if (existing) {
      return existing;
    }

    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });

    localStreamRef.current?.getTracks().forEach((track) => {
      pc.addTrack(track, localStreamRef.current as MediaStream);
    });

    pc.onicecandidate = (event) => {
      if (!event.candidate) {
        return;
      }

      void sendSignal({
        type: "ice",
        from: participantIdRef.current,
        to: remoteId,
        candidate: event.candidate.toJSON(),
      });
    };

    pc.ontrack = (event) => {
      upsertParticipant({
        id: remoteId,
        name: remoteName,
        stream: event.streams[0],
        isLocal: false,
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        closePeerConnection(remoteId);
      }
    };

    const record: PeerRecord = { pc, makingOffer: false };
    peerConnectionsRef.current.set(remoteId, record);
    return record;
  }

  async function makeOffer(remoteId: string, remoteName: string) {
    const record = createPeerConnection(remoteId, remoteName);
    const { pc } = record;

    if (record.makingOffer) {
      return;
    }

    try {
      record.makingOffer = true;
      if (pc.signalingState !== "stable" || pc.localDescription || pc.remoteDescription) {
        return;
      }

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (!pc.localDescription) {
        return;
      }

      await sendSignal({
        type: "offer",
        from: participantIdRef.current,
        to: remoteId,
        sdp: pc.localDescription,
        name: nameRef.current,
      });
    } finally {
      record.makingOffer = false;
    }
  }

  async function handlePresenceSync() {
    const channel = channelRef.current;
    if (!channel) {
      return;
    }

    const state = channel.presenceState<PresenceEntry>();
    const entries = Object.entries(state).map(([id, values]) => ({
      id,
      name: values[0]?.name ?? "Guest",
    }));

    setPresenceCount(entries.length);

    if (
      entries.length > MAX_PARTICIPANTS &&
      entries.some((entry) => entry.id === participantIdRef.current)
    ) {
      setError("Room is full. Maximum 4 participants.");
      await leaveRoom();
      return;
    }

    const activeIds = new Set(entries.map((entry) => entry.id));

    peerConnectionsRef.current.forEach((_, remoteId) => {
      if (!activeIds.has(remoteId)) {
        closePeerConnection(remoteId);
      }
    });

    for (const entry of entries) {
      if (entry.id === participantIdRef.current) {
        continue;
      }

      createPeerConnection(entry.id, entry.name);

      if (participantIdRef.current < entry.id) {
        await makeOffer(entry.id, entry.name);
      }
    }
  }

  async function handleSignal(payload: SignalPayload) {
    if (payload.from === participantIdRef.current) {
      return;
    }

    if ("to" in payload && payload.to !== participantIdRef.current) {
      return;
    }

    switch (payload.type) {
      case "ready":
        createPeerConnection(payload.from, payload.name);
        if (participantIdRef.current < payload.from) {
          await makeOffer(payload.from, payload.name);
        }
        break;
      case "offer": {
        const record = createPeerConnection(payload.from, payload.name);
        await record.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await record.pc.createAnswer();
        await record.pc.setLocalDescription(answer);
        if (!record.pc.localDescription) {
          return;
        }

        await sendSignal({
          type: "answer",
          from: participantIdRef.current,
          to: payload.from,
          sdp: record.pc.localDescription,
          name: nameRef.current,
        });
        break;
      }
      case "answer": {
        const record = peerConnectionsRef.current.get(payload.from);
        if (!record) {
          return;
        }

        await record.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        break;
      }
      case "ice": {
        const record = peerConnectionsRef.current.get(payload.from);
        if (!record) {
          return;
        }

        await record.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        break;
      }
      case "leave":
        closePeerConnection(payload.from);
        break;
    }
  }

  const joinRoom = useEffectEvent(async (targetRoomId: string, displayName: string) => {
    if (!isConfigured) {
      setError("Missing Supabase env vars.");
      setStatus("Configuration missing.");
      return;
    }

    setStatus("Requesting camera and microphone...");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
      });

      const id = randomId();
      const supabase = supabaseRef.current;

      if (!supabase) {
        throw new Error("Supabase client is not ready.");
      }

      localStreamRef.current = stream;
      participantIdRef.current = id;
      syncLocalTrackState("audio", isMicEnabled);
      syncLocalTrackState("video", isCameraEnabled);

      upsertParticipant({
        id,
        name: displayName,
        stream,
        isLocal: true,
      });

      const channel = supabase.channel(`room:${targetRoomId}`, {
        config: {
          presence: { key: id },
        },
      });

      channelRef.current = channel;

      channel
        .on("presence", { event: "sync" }, () => {
          void handlePresenceSync();
        })
        .on("broadcast", { event: SIGNAL_EVENT }, ({ payload }) => {
          void handleSignal(payload as SignalPayload);
        });

      setStatus("Connecting to the room...");

      const subscribeStatus = await new Promise<string>((resolve) => {
        channel.subscribe((status) => resolve(status));
      });

      if (subscribeStatus !== "SUBSCRIBED") {
        throw new Error("Could not connect to the realtime channel.");
      }

      await channel.track({
        name: displayName,
        joinedAt: new Date().toISOString(),
      } satisfies PresenceEntry);

      await sendSignal({ type: "ready", from: id, name: displayName });
      setStatus("Connected");
    } catch (joinError) {
      await leaveRoom();
      setError(
        joinError instanceof Error ? joinError.message : "Could not join the room.",
      );
      setStatus("Join failed.");
    }
  });

  useEffect(() => {
    supabaseRef.current = getSupabaseClient();

    const savedName = sessionStorage.getItem(SESSION_NAME_KEY)?.trim();
    if (!savedName) {
      router.replace("/");
      return;
    }

    nameRef.current = savedName;
    const timeoutId = window.setTimeout(() => {
      void joinRoom(roomId, savedName);
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
      void leaveRoom();
    };
  }, [roomId, router]);

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <div className={styles.controlsGroup}>
          <div className={styles.roomMeta}>
            <span>Room: {roomId}</span>
            <span>
              {presenceCount}/{MAX_PARTICIPANTS}
            </span>
          </div>
          <div className={styles.controls}>
            <button className={styles.controlButton} type="button" onClick={copyRoomLink}>
              {copiedState === "copied"
                ? "Copied"
                : copiedState === "failed"
                  ? "Copy failed"
                  : "Copy link"}
            </button>
            <button
              className={isMicEnabled ? styles.controlButton : styles.controlButtonMuted}
              type="button"
              onClick={toggleMicrophone}
            >
              {isMicEnabled ? "Mic on" : "Mic off"}
            </button>
            <button
              className={
                isCameraEnabled ? styles.controlButton : styles.controlButtonMuted
              }
              type="button"
              onClick={toggleCamera}
            >
              {isCameraEnabled ? "Camera on" : "Camera off"}
            </button>
          </div>
        </div>
        <button
          className={styles.leaveButton}
          type="button"
          onClick={async () => {
            await leaveRoom();
            router.push("/");
          }}
        >
          Leave
        </button>
      </div>

      {!isConfigured ? (
        <p className={styles.overlayMessage}>
          Missing <code>NEXT_PUBLIC_SUPABASE_URL</code> or{" "}
          <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
        </p>
      ) : null}

      {error ? <p className={styles.overlayError}>{error}</p> : null}

      <section className={styles.grid}>
        {participants.length === 0 ? (
          <div className={styles.emptyState}>
            <p>{status}</p>
          </div>
        ) : (
          participants.map((participant) => (
            <VideoTile
              key={participant.id}
              participant={participant}
              muted={participant.isLocal}
            />
          ))
        )}
      </section>
    </main>
  );
}
