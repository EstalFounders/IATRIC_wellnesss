const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const { Server } = require("socket.io");
const { startCronJobs } = require("./src/cron/scheduler");
const http = require("http");

// Redis-backed Socket.IO adapter (optional).
// Only enabled when REDIS_URL is set - enables scaling across multiple
// Node instances/processes. Falls back to in-memory adapter otherwise.
let redisAdapter = null;
const REDIS_URL = process.env.REDIS_URL;
if (REDIS_URL) {
  try {
    const { createAdapter } = require("@socket.io/redis-adapter");
    const { createClient } = require("redis");

    const pubClient = createClient({ url: REDIS_URL });
    const subClient = pubClient.duplicate();

    pubClient.on("error", (err) =>
      console.error("[Redis] Socket.IO pub client error:", err.message),
    );
    subClient.on("error", (err) =>
      console.error("[Redis] Socket.IO sub client error:", err.message),
    );

    Promise.all([pubClient.connect(), subClient.connect()])
      .then(() => {
        console.log("[Redis] Socket.IO Redis adapter connected");
      })
      .catch((err) => {
        console.error("[Redis] Socket.IO Redis adapter connect failed:", err.message);
      });

    redisAdapter = createAdapter(pubClient, subClient);
  } catch (err) {
    console.error(
      "[Redis] Failed to initialize Socket.IO Redis adapter (falling back to in-memory):",
      err.message,
    );
    redisAdapter = null;
  }
}

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// Track active meeting rooms and their participants
const meetings = new Map();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
    ...(redisAdapter ? { adapter: redisAdapter } : {}),
  });

  const roomId = (value) => (typeof value === "string" ? value.trim() : "");
  const roomParticipants = async (meetingId) => {
    if (redisAdapter) {
      const sockets = await io.in(meetingId).fetchSockets();
      return sockets.map((roomSocket) => participantFromSocket(roomSocket));
    }
    return getParticipantsList(meetings.get(meetingId) || new Map());
  };
  const emitRoomDiagnostics = (event, meetingId, socket, count) => {
    console.log(`[MeetingRoom] ${event}`, JSON.stringify({
      meetingId,
      socketId: socket.id,
      role: socket.data.role,
      pid: process.pid,
      participantCount: count,
      roomId: meetingId,
    }));
  };

  io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // ---- JOIN ROOM ----
    socket.on("join-room", async ({ meetingId: requestedMeetingId, role, userData } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId) return;

      // Leave any previous rooms (except the default socket room)
      for (const room of socket.rooms) {
        if (room !== socket.id) {
          socket.leave(room);
        }
      }

      // Join the meeting room
      socket.join(meetingId);
      socket.data.meetingId = meetingId;
      socket.data.role = role;
      socket.data.userData = userData;
      socket.data.joinedAt = new Date().toISOString();
      socket.data.isVideoOn = null;
      socket.data.isAudioOn = null;
      socket.data.isHandRaised = false;

      // Track participant in the meeting
      if (!meetings.has(meetingId)) {
        meetings.set(meetingId, new Map());
      }
      const participants = meetings.get(meetingId);
      participants.set(socket.id, {
        socketId: socket.id,
        role,
        userData: userData || {},
        joinedAt: new Date().toISOString(),
        isVideoOn: null,
        isAudioOn: null,
        isHandRaised: false,
      });

      const participantList = await roomParticipants(meetingId);
      emitRoomDiagnostics("join", meetingId, socket, participantList.length);

      // Notify others in the room that this participant joined
      socket.to(meetingId).emit("participant-joined", {
        socketId: socket.id,
        role,
        userData: userData || {},
        participants: participantList,
      });

      // Send the current participants list to the newly joined user
      socket.emit("room-participants", {
        participants: participantList,
        yourSocketId: socket.id,
      });

      // If this is not the first participant, mark meeting as active
      if (participantList.length >= 2) {
        io.to(meetingId).emit("meeting-active", {
          message: "Both participants have joined",
        });
      }
    });

    // ---- CHAT MESSAGE ----
    socket.on("send-message", ({ meetingId: requestedMeetingId, message } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId || !message) return;
      // Broadcast to everyone EXCEPT the sender (sender already added message locally)
      socket.to(meetingId).emit("receive-message", {
        ...message,
        socketId: socket.id,
        role: socket.data.role,
      });
    });

    // ---- CAMERA TOGGLE (dedicated event with user notification) ----
    socket.on("camera-toggle", ({ meetingId: requestedMeetingId, isVideoOn } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId) return;
      socket.data.isVideoOn = Boolean(isVideoOn);
      const participants = meetings.get(meetingId);
      if (participants) {
        const participant = participants.get(socket.id);
        if (participant) {
          participant.isVideoOn = isVideoOn;
        }
      }
      // Broadcast to everyone except sender
      socket.to(meetingId).emit("participant-camera-toggle", {
        socketId: socket.id,
        role: socket.data.role,
        isVideoOn,
        userId: socket.data.role, // 'patient' or 'doctor'
      });
    });

    // ---- TYPING INDICATOR ----
    socket.on("typing", ({ meetingId: requestedMeetingId, isTyping } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId) return;
      socket.to(meetingId).emit("user-typing", {
        socketId: socket.id,
        role: socket.data.role,
        isTyping,
      });
    });

    // ---- MEDIA STATE CHANGE ----
    socket.on("media-state-change", ({ meetingId: requestedMeetingId, type, value } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId) return;
      if (type === "video") socket.data.isVideoOn = Boolean(value);
      if (type === "audio") socket.data.isAudioOn = Boolean(value);
      if (type === "handRaise") socket.data.isHandRaised = Boolean(value);
      const participants = meetings.get(meetingId);
      if (participants) {
        const participant = participants.get(socket.id);
        if (participant) {
          if (type === "video") participant.isVideoOn = value;
          if (type === "audio") participant.isAudioOn = value;
          if (type === "handRaise") participant.isHandRaised = value;
        }
      }
      socket.to(meetingId).emit("participant-media-change", {
        socketId: socket.id,
        role: socket.data.role,
        type,
        value,
      });
    });

    // ---- WEBRTC SIGNALING ----
    // Forward offer from caller (second participant) to the first participant
    socket.on("webrtc-offer", ({ meetingId: requestedMeetingId, offer, to } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId || !offer) return;
      socket.to(meetingId).emit("webrtc-offer", { offer, from: socket.id, ...(to ? { to } : {}) });
    });

    // Forward answer back to the caller
    socket.on("webrtc-answer", ({ meetingId: requestedMeetingId, answer, to } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId || !answer) return;
      socket.to(meetingId).emit("webrtc-answer", { answer, from: socket.id, ...(to ? { to } : {}) });
    });

    // Forward ICE candidates between peers
    socket.on("webrtc-ice-candidate", ({ meetingId: requestedMeetingId, candidate, to } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId || !candidate) return;
      socket.to(meetingId).emit("webrtc-ice-candidate", { candidate, from: socket.id, ...(to ? { to } : {}) });
    });

    // The answering side had no live media in time and needs a fresh offer.
    // Without this relay the retry request was silently dropped and the call
    // stayed one-way (no audio) until one participant reloaded.
    socket.on("webrtc-offer-retry", ({ meetingId: requestedMeetingId, to } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId) return;
      socket.to(meetingId).emit("webrtc-offer-retry", { from: socket.id, to });
    });

    // ---- FILE SHARED ----
    socket.on("file-shared", ({ meetingId: requestedMeetingId, fileData } = {}) => {
      const meetingId = roomId(requestedMeetingId);
      if (!meetingId || socket.data.meetingId !== meetingId || !fileData) return;
      socket.to(meetingId).emit("receive-file", {
        ...fileData,
        uploadedBy: socket.data.role,
        socketId: socket.id,
      });
    });

    // ---- DISCONNECT ----
    socket.on("leave-room", async ({ meetingId: requestedMeetingId } = {}) => {
      const meetingId = roomId(requestedMeetingId) || socket.data.meetingId;
      if (!meetingId || socket.data.meetingId !== meetingId) return;
      await removeParticipant(meetingId);
      socket.leave(meetingId);
    });

    const removeParticipant = async (meetingId) => {
      const participants = meetings.get(meetingId);
      if (participants) {
        participants.delete(socket.id);
        if (participants.size === 0) meetings.delete(meetingId);
      }
      const remaining = await roomParticipants(meetingId);
      socket.to(meetingId).emit("participant-left", {
        socketId: socket.id,
        role: socket.data.role,
        userData: socket.data.userData,
        participants: remaining,
      });
      emitRoomDiagnostics("leave", meetingId, socket, remaining.length);
      socket.data.meetingId = null;
    };

    socket.on("disconnect", async () => {
      const { meetingId, role } = socket.data;
      console.log(`Socket disconnected: ${socket.id} from room ${meetingId}`);

      if (meetingId) {
        await removeParticipant(meetingId);
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);

    // ─────────────────────────────────────────────
    // CRON JOBS
    // Registry + scheduling live in src/cron: add a job in
    // src/cron/jobs.js and enable/disable it with its env flag in .env.
    // ─────────────────────────────────────────────
    startCronJobs({ hostname, port });

    // LOG MONITOR: import PM2 logs into MongoDB when enabled
    if (process.env.LOG_MONITOR_ENABLED === "true") {
      fetch(`http://${hostname}:${port}/api/logs/monitor`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-log-boot": "1" },
      })
        .then((r) => r.json())
        .then((j) => console.log("[log-monitor] boot start:", JSON.stringify(j)))
        .catch((e) => console.error("[log-monitor] boot start failed:", e.message));
    }
  });
});

/**
 * Helper to get a serializable list of participants
 */
function getParticipantsList(participantsMap) {
  const list = [];
  for (const [socketId, data] of participantsMap) {
    list.push({
      socketId,
      role: data.role,
      userData: data.userData,
      joinedAt: data.joinedAt,
      isVideoOn: data.isVideoOn,
      isAudioOn: data.isAudioOn,
      isHandRaised: data.isHandRaised,
    });
  }
  return list;
}

function participantFromSocket(socket) {
  return {
    socketId: socket.id,
    role: socket.data.role,
    userData: socket.data.userData || {},
    joinedAt: socket.data.joinedAt,
    isVideoOn: socket.data.isVideoOn ?? null,
    isAudioOn: socket.data.isAudioOn ?? null,
    isHandRaised: socket.data.isHandRaised ?? false,
  };
}
