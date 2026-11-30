"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import styles from "../../../styles/Meeting.module.css";
import chatStyles from "../../../styles/components/ChatPanel.module.css";
import fileStyles from "../../../styles/components/FileShare.module.css";
import infoStyles from "../../../styles/components/ParticipantInfo.module.css";
import { getSocket } from "../../lib/socket";
import { doctorDisplayName } from "../../utils/doctorName";
import { uploadConsultationFile } from "../../services/consultationFile";
import useConsultationRecorder from "./useConsultationRecorder";

const formatFileSize = (bytes) => {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
};

const getFileIcon = (type) => {
  type = type || "application/octet-stream";
  if (type.startsWith("image/")) return { emoji: "🖼️", className: fileStyles.fileIconImage };
  if (type === "application/pdf") return { emoji: "📄", className: fileStyles.fileIconPdf };
  if (type.includes("document") || type.includes("sheet") || type.includes("text")) return { emoji: "📝", className: fileStyles.fileIconDoc };
  return { emoji: "📁", className: fileStyles.fileIconGeneric };
};

// Live recording state shown in the consultation header. Idle hides itself, so
// nothing extra is rendered before the automatic recording begins.
const RecordingIndicator = ({ isRecording, isUploading, isSaved, hasError, error }) => {
  if (hasError) {
    return (
      <div
        className={`${styles.recordingBadge} ${styles.recordingBadgeError}`}
        title={error || "Recording failed"}
      >
        ⚠️ {error || "Recording failed"}
      </div>
    );
  }
  if (isUploading) {
    return <div className={styles.recordingBadge}>⏳ Saving recording…</div>;
  }
  if (isSaved) {
    return <div className={styles.recordingBadge}>✅ Recording saved</div>;
  }
  if (isRecording) {
    return (
      <div className={styles.recordingBadge}>
        <span className={styles.recordingDot} />
        Recording
      </div>
    );
  }
  return null;
};

const useTimer = (isRunning) => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [isRunning]);
  const format = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  return { elapsed, formattedTime: format(elapsed) };
};

const SidePanel = ({ activeTab, onTabChange, onClose, consultation, messages, onSendMessage, files, onFileUpload, onFileDownload, userType, remoteTyping }) => {
  const [chatText, setChatText] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const typingTimeoutRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState([]);
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = (e) => {
    e?.preventDefault();
    if (!chatText.trim()) return;
    onSendMessage(chatText);
    setChatText("");
    setIsTyping(false);
    // Notify server typing stopped
    const socket = getSocket();
    const mid = consultation?.meetingId || consultation?._id;
    if (mid) socket.emit("typing", { meetingId: mid, isTyping: false });
  };

  const handleTextChange = (e) => {
    setChatText(e.target.value);
    setIsTyping(true);
    // Emit typing event to server
    const socket = getSocket();
    const mid = consultation?.meetingId || consultation?._id;
    if (mid) socket.emit("typing", { meetingId: mid, isTyping: true });
    // Clear typing after 2 seconds of inactivity
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      if (mid) socket.emit("typing", { meetingId: mid, isTyping: false });
    }, 2000);
  };

  const handleEmojiSelect = (emoji) => {
    setChatText((prev) => prev + emoji);
    setShowEmoji(false);
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    Array.from(e.dataTransfer.files).forEach((file) => onFileUpload(file, setUploadProgress));
  };

  const handleFileSelect = (e) => {
    Array.from(e.target.files).forEach((file) => onFileUpload(file, setUploadProgress));
    e.target.value = "";
  };

  const isDoctor = userType === "doctor";
  const patientName = consultation?.name || "Patient";
  const doctorName =
    doctorDisplayName(consultation?.doctorDetails?.name) || "Doctor";
  const doctorSpecialty = consultation?.doctorDetails?.speciality || "General";
  const patientMobNo = consultation?.patientMobNo || "";
  const consultationPrice = consultation?.consultationprice || "";
  const consultationType = consultation?.consultationType || "Audio";
  const appointmentTime = consultation?.appointmentTime ? new Date(consultation.appointmentTime).toLocaleString() : "N/A";
  const status = consultation?.status || "OPEN";

  const tabs = [
    { id: "chat", label: "Chat", badge: messages.filter((m) => m.sender !== (isDoctor ? "Doctor" : "Patient")).length },
    { id: "files", label: "Files", badge: files.length },
    { id: "info", label: "Info" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className={styles.sidePanelTabs}>
        {tabs.map((tab) => (
          <button key={tab.id} className={`${styles.sidePanelTab} ${activeTab === tab.id ? styles.sidePanelTabActive : ""}`} onClick={() => onTabChange(tab.id)}>
            {tab.label}
            {tab.badge > 0 && <span className={styles.sidePanelTabBadge}>{tab.badge}</span>}
          </button>
        ))}
      </div>

      <div className={styles.sidePanelContent}>
        {activeTab === "chat" && (
          <div className={chatStyles.chatContainer}>
            <div className={chatStyles.chatHeader}>
              <span className={chatStyles.chatTitle}>💬 Consultation Chat</span>
              <button className={chatStyles.chatCloseBtn} onClick={onClose}>✕</button>
            </div>
            {messages.length === 0 ? (
              <div className={chatStyles.emptyChat}>
                <div className={chatStyles.emptyChatIcon}>💬</div>
                <div className={chatStyles.emptyChatText}>No messages yet. Start the conversation!</div>
              </div>
            ) : (
              <div className={chatStyles.messagesContainer}>
                {messages.map((msg, i) => {
                  const isPatientMsg = msg.sender === "Patient";
                  return (
                    <div key={i} className={`${chatStyles.messageWrapper} ${isPatientMsg ? chatStyles.messageWrapperPatient : chatStyles.messageWrapperDoctor}`}>
                      <span className={chatStyles.messageSender}>{msg.sender}</span>
                      <div className={`${chatStyles.messageBubble} ${isPatientMsg ? chatStyles.messageBubblePatient : chatStyles.messageBubbleDoctor}`}>{msg.text}</div>
                      <span className={`${chatStyles.messageTimestamp} ${!isPatientMsg ? chatStyles.messageTimestampDoctor : ""}`}>{msg.timestamp}</span>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
            {/* Remote typing indicator */}
            {remoteTyping && (
              <div className={chatStyles.typingIndicator}>
                <span>{remoteTyping === "doctor" ? "Doctor" : "Patient"} is typing</span>
                <span className={chatStyles.typingDots}>
                  <span className={chatStyles.typingDot} /><span className={chatStyles.typingDot} /><span className={chatStyles.typingDot} />
                </span>
              </div>
            )}
            <form className={chatStyles.inputContainer} onSubmit={handleSend}>
              <button type="button" className={chatStyles.emojiBtn} onClick={() => setShowEmoji(!showEmoji)} title="Emoji">😊</button>
              <input className={chatStyles.chatInput} type="text" value={chatText} onChange={handleTextChange} placeholder="Type a message..." />
              <button type="submit" className={chatStyles.sendBtn} disabled={!chatText.trim()} title="Send">➤</button>
            </form>
            {showEmoji && (
              <div className={chatStyles.emojiPicker}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 4, padding: 8, background: "#2a2a4a", borderRadius: 8, border: "1px solid rgba(255,255,255,0.1)" }}>
                  {["😀","😂","😍","🤔","😢","😡","👍","👎","❤️","🎉","💊","🏥","🩺","📋","✅","❌"].map((emoji) => (
                    <button key={emoji} onClick={() => handleEmojiSelect(emoji)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, padding: 4 }}>{emoji}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "files" && (
          <div className={fileStyles.fileContainer}>
            <div className={fileStyles.fileHeader}>
              <span className={fileStyles.fileTitle}>📎 Shared Files</span>
              <button className={fileStyles.fileCloseBtn} onClick={onClose}>✕</button>
            </div>
            <div className={`${fileStyles.dropZone} ${dragActive ? fileStyles.dropZoneActive : ""}`} onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop} onClick={() => fileInputRef.current?.click()}>
              <div className={fileStyles.dropZoneIcon}>📤</div>
              <div className={fileStyles.dropZoneText}>Drag & drop files here</div>
              <div className={fileStyles.dropZoneSubtext}>or click to browse</div>
            </div>
            <input ref={fileInputRef} type="file" className={fileStyles.hiddenInput} onChange={handleFileSelect} multiple />
            {uploadProgress.length > 0 && (
              <div className={fileStyles.uploadProgress}>
                {uploadProgress.map((p, i) => (
                  <div key={i} className={fileStyles.progressItem}>
                    <div className={fileStyles.progressBar}><div className={fileStyles.progressFill} style={{ width: `${p.progress}%` }} /></div>
                    <span className={fileStyles.progressText}>{p.error || `${p.progress}%`}</span>
                  </div>
                ))}
              </div>
            )}
            {files.length === 0 ? (
              <div className={fileStyles.emptyFiles}>
                <div className={fileStyles.emptyFilesIcon}>📁</div>
                <div className={fileStyles.emptyFilesText}>No files shared yet</div>
              </div>
            ) : (
              <div className={fileStyles.fileList}>
                {files.map((file, i) => {
                  const icon = getFileIcon(file.type);
                  return (
                    <div key={i} className={fileStyles.fileItem}>
                      <div className={`${fileStyles.fileIcon} ${icon.className}`}>{icon.emoji}</div>
                      <div className={fileStyles.fileInfo}>
                        <div className={fileStyles.fileName}>{file.name}</div>
                        <div className={fileStyles.fileMeta}>{formatFileSize(file.size)}</div>
                      </div>
                      <div className={fileStyles.fileActions}>
                        {(file.type.startsWith("image/") || file.type === "application/pdf") && (
                          <button type="button" className={fileStyles.fileActionBtn} onClick={() => {
                            if (file.url) window.open(file.url, "_blank", "noopener,noreferrer");
                          }} title="Preview">👁️</button>
                        )}
                        <button type="button" className={fileStyles.fileActionBtn} onClick={() => onFileDownload(file)} title="Download">⬇️</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "info" && (
          <div className={infoStyles.panelContainer}>
            <div className={infoStyles.panelHeader}>
              <span className={infoStyles.panelTitle}>ℹ️ Meeting Info</span>
              <button className={infoStyles.panelCloseBtn} onClick={onClose}>✕</button>
            </div>
            <div className={infoStyles.panelContent}>
              <div className={infoStyles.userCard}>
                <div className={`${infoStyles.userAvatar} ${infoStyles.avatarDoctor}`}>👨‍⚕️</div>
                <div className={infoStyles.userDetails}>
                  <div className={infoStyles.userName}>{doctorName}</div>
                  <div className={infoStyles.userRole}>Doctor</div>
                  <div className={infoStyles.userSpecialty}>{doctorSpecialty}</div>
                  <div className={infoStyles.userStatus}>
                    <span className={`${infoStyles.statusDot} ${infoStyles.statusOnline}`} /> Online
                  </div>
                </div>
              </div>
              <div className={infoStyles.userCard}>
                <div className={`${infoStyles.userAvatar} ${infoStyles.avatarPatient}`}>👤</div>
                <div className={infoStyles.userDetails}>
                  <div className={infoStyles.userName}>{patientName}</div>
                  <div className={infoStyles.userRole}>Patient</div>
                  {/* Hide the patient's mobile number from the doctor's view */}
                  {!isDoctor && (
                    <div className={infoStyles.userSpecialty}>Mobile: {patientMobNo}</div>
                  )}
                  <div className={infoStyles.userStatus}>
                    <span className={`${infoStyles.statusDot} ${infoStyles.statusOnline}`} /> Online
                  </div>
                </div>
              </div>
              <div className={infoStyles.section}>
                <div className={infoStyles.sectionTitle}>Consultation Details</div>
                <div className={infoStyles.appointmentDetails}>
                  <div className={infoStyles.appointmentRow}>
                    <span className={infoStyles.appointmentIcon}>📋</span>
                    <span className={infoStyles.appointmentText}>Status</span>
                    <span className={infoStyles.appointmentValue}>{status}</span>
                  </div>
                  <div className={infoStyles.appointmentRow}>
                    <span className={infoStyles.appointmentIcon}>🎧</span>
                    <span className={infoStyles.appointmentText}>Type</span>
                    <span className={infoStyles.appointmentValue}>{consultationType}</span>
                  </div>
                  {consultationPrice && (
                    <div className={infoStyles.appointmentRow}>
                      <span className={infoStyles.appointmentIcon}>💰</span>
                      <span className={infoStyles.appointmentText}>Fee</span>
                      <span className={infoStyles.appointmentValue}>₹{consultationPrice}</span>
                    </div>
                  )}
                  <div className={infoStyles.appointmentRow}>
                    <span className={infoStyles.appointmentIcon}>📅</span>
                    <span className={infoStyles.appointmentText}>Appointment</span>
                    <span className={infoStyles.appointmentValue}>{appointmentTime}</span>
                  </div>
                  <div className={infoStyles.appointmentRow}>
                    <span className={infoStyles.appointmentIcon}>🩺</span>
                    <span className={infoStyles.appointmentText}>Symptoms</span>
                    <span className={infoStyles.appointmentValue}>{consultation?.symptoms || "N/A"}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// Attach a track to an already-created transceiver. `replaceTrack` on its own
// does not advertise an msid, so the peer receives the track in a stream-less
// track (and iOS Safari refuses to render/play it); `setStreams` puts the
// proper `a=msid` in the SDP so `ontrack`'s `event.streams[0]` is populated.
const attachTrack = async (transceiver, track, stream) => {
  try {
    await transceiver.sender.replaceTrack(track);
    if (stream && typeof transceiver.sender.setStreams === "function") {
      transceiver.sender.setStreams(stream);
    }
  } catch (err) {
    console.error("[WebRTC-DIAG] Failed to attach local track", track?.kind, err);
  }
};

// The remote audio sink. Kept in the render tree (display:none media elements
// are not played by iOS Safari) but visually neutralised.
const hiddenAudioStyle = {
  position: "absolute",
  width: 1,
  height: 1,
  opacity: 0,
  pointerEvents: "none",
};

// ---- Transceiver helpers (offer/answer paths + diagnostics) ----
// RTCRtpTransceiver has no `kind` of its own; the receiver/sender track kind is
// the only reliable way to tell an audio m-line from a video one.
const transceiverKind = (transceiver) =>
  transceiver?.receiver?.track?.kind || transceiver?.sender?.track?.kind || null;

const findTransceiver = (pc, kind) =>
  pc?.getTransceivers().find((transceiver) => transceiverKind(transceiver) === kind) || null;

// `direction` is what was negotiated, `currentDirection` is what is actually
// happening (null until the SDP is applied). Logging both is what makes a
// one-way-silent call diagnosable: a "recvonly" audio m-line can never send,
// whatever the UI says.
const logTransceivers = (label, pc) => {
  if (!pc) return [];
  const snapshot = pc.getTransceivers().map((transceiver) => ({
    kind: transceiverKind(transceiver),
    direction: transceiver.direction,
    currentDirection: transceiver.currentDirection,
    sending: transceiver.sender?.track
      ? `${transceiver.sender.track.kind}:${transceiver.sender.track.readyState}${
          transceiver.sender.track.enabled ? "" : ":disabled"
        }`
      : "none",
  }));
  console.log(`[WebRTC-DIAG] ${label}`, snapshot);
  return snapshot;
};

// ---- Media failure helpers ----
// `getUserMedia` fails for very different reasons that used to collapse into one
// toast ("No camera or microphone access"), so a report from the field could not
// be acted on: a WhatsApp/Instagram in-app browser, a plain-http link, a denied
// permission and a camera held by another app all need a different answer.
const detectMediaEnvironment = () => {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      ua: "",
      isSecure: false,
      hasMediaDevices: false,
      inAppBrowser: "",
      canUseMedia: false,
      origin: "",
      port: "",
    };
  }
  const ua = navigator.userAgent || "";
  const inAppMatch = ua.match(/(FBAN|FBAV|Instagram|Line\/|Twitter|WhatsApp)/i);
  const hasMediaDevices =
    Boolean(navigator.mediaDevices) && typeof navigator.mediaDevices.getUserMedia === "function";
  const { hostname = "", origin = "", port = "" } = window.location || {};
  // `http://localhost` counts as a secure context, a LAN IP over http:// does not.
  // Loopback is listed explicitly so a browser that reports no secure context
  // there (or an SSR-time mock) still gets the media path instead of the banner.
  const isLoopback = /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(hostname);
  const isSecure = Boolean(window.isSecureContext) || isLoopback;
  return {
    ua,
    isSecure,
    hasMediaDevices,
    inAppBrowser: inAppMatch ? inAppMatch[1] : "",
    canUseMedia: isSecure && hasMediaDevices,
    origin,
    port,
  };
};

const isIosDevice = (ua) =>
  /iPad|iPhone|iPod/.test(ua) ||
  (/Macintosh/.test(ua) && typeof document !== "undefined" && "ontouchend" in document);

// Android can hand the URL over to Chrome from inside a WebView; iOS has no such
// scheme, so the banner tells the user which menu item to tap instead.
const browserHandoffHref = (env) => {
  if (typeof window === "undefined" || !/Android/i.test(env.ua || "")) return "";
  const { protocol, host, pathname, search, hash } = window.location;
  const scheme = protocol.replace(":", "");
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=${scheme};package=com.android.chrome;end`;
};

const OPEN_IN_BROWSER_HINT = {
  ios: "Tap ⋯ (or the compass icon) in the corner and choose “Open in Safari”.",
  android: "Tap ⋮ in the corner and choose “Open in browser”.",
};

const describeMediaError = (err, env = detectMediaEnvironment()) => {
  const name = err?.name || "";
  const base = {
    retry: true,
    openInBrowser: false,
    handoffHref: "",
    ios: isIosDevice(env.ua),
    inAppBrowser: Boolean(env.inAppBrowser),
  };
  if (!env.isSecure) {
    // Say which address the user is actually on: almost every report of this is
    // a phone opened through the LAN address (`http://192.168.x.x:3000`) while
    // the same machine works on `http://localhost:3000`.
    const isLoopbackOrigin = /\/\/(localhost|127(\.\d+){3}|\[::1\])(:|\/|$)/i.test(env.origin || "");
    const localHint = env.port && !isLoopbackOrigin ? ` (on this computer: http://localhost:${env.port})` : "";
    return {
      ...base,
      kind: "insecure-context",
      title: "This meeting link is not secure (http)",
      detail: `Browsers only allow the microphone and camera on https:// links, but you are on ${
        env.origin || "an http:// address"
      }. Open the https:// meeting link instead${localHint}.`,
    };
  }
  if (!env.hasMediaDevices) {
    return {
      ...base,
      kind: "no-media-api",
      openInBrowser: true,
      handoffHref: browserHandoffHref(env),
      title: "This browser cannot use the microphone or camera",
      detail: base.ios ? OPEN_IN_BROWSER_HINT.ios : OPEN_IN_BROWSER_HINT.android,
    };
  }
  if (env.inAppBrowser) {
    return {
      ...base,
      kind: "in-app-browser",
      openInBrowser: true,
      handoffHref: browserHandoffHref(env),
      title: "This in-app browser blocks the microphone and camera",
      detail: base.ios ? OPEN_IN_BROWSER_HINT.ios : OPEN_IN_BROWSER_HINT.android,
    };
  }
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return {
        ...base,
        kind: "denied",
        title: "Microphone and camera are blocked",
        detail:
          "Allow them for this site (tap the lock/ⓘ icon in the address bar → Permissions), then try again.",
      };
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return {
        ...base,
        kind: "busy",
        title: "The camera or microphone is in use by another app",
        detail:
          "Close other tabs or apps using the camera (this also happens when the same device is opened twice), then try again.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return {
        ...base,
        kind: "no-device",
        title: "No microphone or camera was found",
        detail: "Connect a headset or microphone, then try again.",
      };
    default:
      return {
        ...base,
        kind: "unknown",
        title: "The microphone and camera could not be started",
        detail: err?.name ? `${err.name}: ${err.message}` : "Try again, or reconnect from the appointment page.",
      };
  }
};

// One line in the console that answers "why is there no media?" without a
// second round-trip with the person on the phone.
const logMediaDiagnostics = (env, err) => {
  console.warn("[media] getUserMedia unavailable", {
    name: err?.name || "(none)",
    message: err?.message || "(none)",
    origin: env.origin || "(unknown)",
    secureContext: env.isSecure,
    hasMediaDevices: env.hasMediaDevices,
    inAppBrowser: env.inAppBrowser || "none",
    userAgent: env.ua,
  });
  try {
    if (navigator.permissions && typeof navigator.permissions.query === "function") {
      ["microphone", "camera"].forEach((name) => {
        try {
          navigator.permissions.query({ name }).then(
            (status) => console.info(`[media] permission ${name}: ${status.state}`),
            () => {},
          );
        } catch (queryErr) {
          // Safari/Firefox reject unknown permission names outright.
        }
      });
    }
  } catch (permErr) {
    // `navigator.permissions` is missing in older WebViews: not fatal.
  }
};

export default function MeetingRoom({ consultation, userType, meetingId }) {
  const [meetingState, setMeetingState] = useState("connecting");
  const [isAudioOn, setIsAudioOn] = useState(false);
  const [isVideoOn, setIsVideoOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [remoteHandRaised, setRemoteHandRaised] = useState(false);
  // Closed until the user opens Chat/Files from the control bar: the room used to
  // open with the panel covering part of the video (and the whole control bar on
  // <=768px, where the panel is a full-screen overlay).
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);
  const [sidePanelTab, setSidePanelTab] = useState("chat");
  const [messages, setMessages] = useState([]);
  const [files, setFiles] = useState([]);
  const [remoteTyping, setRemoteTyping] = useState(null);
  const [participantCount, setParticipantCount] = useState(0);
  const [remoteStream, setRemoteStream] = useState(null);
  const [isWebRTCConnected, setIsWebRTCConnected] = useState(false);
  const [remoteVideoOn, setRemoteVideoOn] = useState(false);
  const [remoteAudioOn, setRemoteAudioOn] = useState(false);
  const [remoteAudioPlaybackError, setRemoteAudioPlaybackError] = useState(false);
  // True once local camera/mic media is acquired so the WebRTC offer effect
  // can reliably re-run (refs alone never trigger a React re-render).
  const [localMediaReady, setLocalMediaReady] = useState(false);
  // Our own socket id (for deterministic initiator).
  const [mySocketId, setMySocketId] = useState(null);
  // The other participant's socket id (peer) for glare-free handshake.
  const [peerSocketId, setPeerSocketId] = useState(null);
  // Camera toggle toast notification
  const [cameraToast, setCameraToast] = useState(null);
  const cameraToastTimerRef = useRef(null);
  // Persistent explanation of why local media is unavailable. A permission
  // problem must stay on screen (with a retry), unlike the 6s camera toast -
  // that toast is why "no audio and video permission" could never be acted on.
  const [mediaIssue, setMediaIssue] = useState(null);
  // Bumped by the banner's "Try again" button to re-run the acquisition effect.
  const [mediaRetry, setMediaRetry] = useState(0);
  // Increments per acquisition run so a superseded run cannot attach a stream
  // after the run that replaced it already stopped the previous one (iOS throws
  // NotReadableError when two getUserMedia calls overlap).
  const mediaAttemptRef = useRef(0);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  // Plays the remote participant's audio during audio-only consultations.
  // The audio-only screen has no <video> element, so without this hidden
  // <audio> element neither participant could hear the other.
  const remoteAudioRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const remoteMediaStreamRef = useRef(null);
  const activePeerSocketIdRef = useRef(null);
  const peerGenerationRef = useRef(0);
  const activeOfferFingerprintRef = useRef(null);
  const peerSocketIdRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  // Pending "still disconnected?" check. A short ICE blip must not tear the
  // call down (that drops the audio entirely); only `failed` does.
  const iceDisconnectedTimerRef = useRef(null);
  // ICE candidates that arrive before the remote SDP description is applied
  // get buffered here and flushed right after setRemoteDescription(). Without
  // this, trickle candidates are dropped with InvalidStateError and media
  // (audio) can never establish.
  const pendingIceCandidatesRef = useRef([]);
  // Peer id for which we already forced the microphone open (once per peer, so a
  // deliberate mute afterwards is never overridden).
  const micOpenedForRef = useRef(null);
  // Peer id for which we already tried the "our audio m-line is recvonly"
  // renegotiation, so a failing repair cannot loop offers forever.
  const audioRepairRef = useRef(null);
  // Repair budget of the two-way audio watchdog (see the effect below). The
  // negotiation-time checks run once, so a direction that dies afterwards used to
  // stay silent until a reload; this budget caps the automatic rebuilds *per peer*
  // (kept across reconnects, otherwise an unfixable case would rebuild forever).
  const twoWayRepairRef = useRef({ peer: null, count: 0, gaveUp: false });
  // Microphone tracks that already have the watchdog listeners attached.
  const watchedMicTracksRef = useRef(null);
  if (watchedMicTracksRef.current === null) watchedMicTracksRef.current = new WeakSet();
  const socketRef = useRef(null);
  const { formattedTime } = useTimer(meetingState === "active");

  const isDoctor = userType === "doctor";
  // Audio-only consultation detection. The booking form stores "Audio" for an
  // audio consultation and "Video" (sometimes "Video Call") for a video one, but
  // the value has arrived as an array and in mixed case from older records, so it
  // is normalised instead of compared literally: anything mentioning "audio"
  // (never "video") is an audio consultation. A missing/unknown value keeps the
  // previous behaviour (video), so no consultation loses its camera by accident.
  const consultationTypeValue = Array.isArray(consultation?.consultationType)
    ? consultation.consultationType[0]
    : consultation?.consultationType;
  const normalizedConsultationType = String(consultationTypeValue || "").toLowerCase();
  // "Call" is the legacy label for an audio consultation ("Video Call" stays
  // video because of the "video" check).
  const isAudioOnly =
    !normalizedConsultationType.includes("video") &&
    (normalizedConsultationType.includes("audio") || normalizedConsultationType === "call");
  const rawMeetingId = meetingId || consultation?.meetingId || consultation?._id;
  const mid = typeof rawMeetingId === "string" ? rawMeetingId.trim() : "";

  // The consultation is recorded from the doctor's room only: their browser
  // holds both the local and the remote (patient) streams, so a single mixed
  // recording captures everyone without two uploads racing for the same field.
  // It starts automatically once the call is active and both the room and the
  // local media are ready, and finalises/uploads when the call ends.
  const {
    isRecording,
    isUploading,
    isSaved,
    hasError,
    error: recordingError,
    start: startRecording,
    stop: stopRecording,
    retryUpload,
  } = useConsultationRecorder({
    // Recording no longer waits for `localMediaReady`: a desktop without a
    // camera (or with a denied permission) never set that flag, so the whole
    // consultation silently went unrecorded. The recorder itself now waits for
    // whichever stream appears (the peer's is enough) and reports the failure.
    enabled: isDoctor && meetingState === "active",
    consultation,
    meetingId: mid,
    localStreamRef,
    localVideoRef,
    remoteStream,
    remoteVideoRef,
    isAudioOnly,
    localLabel: isDoctor ? "Doctor" : "Patient",
    remoteLabel: isDoctor ? "Patient" : "Doctor",
  });

  // ---- Socket.io Connection ----
  useEffect(() => {
    if (!mid) return;

    const socket = getSocket();
    socketRef.current = socket;
    setMySocketId(socket.id);

    const handleConnect = () => {
      console.log("Socket connected, joining room:", mid);
      setMySocketId(socket.id);
      const userName = isDoctor
        ? doctorDisplayName(consultation?.doctorDetails?.name) || "Doctor"
        : consultation?.name || "Patient";
      socket.emit("join-room", {
        meetingId: mid,
        role: userType,
        userData: { name: userName, role: userType },
      });
    };

    // If already connected, join immediately
    if (socket.connected) {
      handleConnect();
    }

    socket.on("connect", handleConnect);

    // ---- Room members: identifiers for the deterministic handshake ----
    const extractPeers = (participants) => {
      if (!participants || participants.length < 2) {
        peerSocketIdRef.current = null;
        setPeerSocketId(null);
        return;
      }
      const other = participants.find((p) => p.socketId !== socket.id);
      peerSocketIdRef.current = other?.socketId || null;
      setPeerSocketId(other?.socketId || null);
      if (other) {
        if (typeof other.isAudioOn === "boolean") setRemoteAudioOn(other.isAudioOn);
        if (typeof other.isVideoOn === "boolean") setRemoteVideoOn(other.isVideoOn);
        if (typeof other.isHandRaised === "boolean") setRemoteHandRaised(other.isHandRaised);
      }
    };

    const handleParticipantMediaChange = (data) => {
      if (!data || data.socketId === socket.id) return;
      if (data.type === "audio") setRemoteAudioOn(Boolean(data.value));
      if (data.type === "video") setRemoteVideoOn(Boolean(data.value));
      if (data.type === "handRaise") setRemoteHandRaised(Boolean(data.value));
    };

    // Apply any ICE candidates that arrived before the remote description was
    // set (Trickle-ICE race) now that the SDP is in place.
    const flushPendingIceCandidates = async (pc) => {
      const pending = pendingIceCandidatesRef.current;
      if (!pc || !pc.remoteDescription || pending.length === 0) return;
      pendingIceCandidatesRef.current = [];
      console.log(`[WebRTC-DIAG] Flushing ${pending.length} buffered ICE candidate(s)`);
      for (const cand of pending) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (err) {
          console.error("[WebRTC-DIAG] Buffered ICE candidate failed:", err);
        }
      }
    };

    // ---- Participant joined ----
    socket.on("participant-joined", (data) => {
      console.log("Participant joined:", data);
      setParticipantCount(data.participants?.length || 1);
      extractPeers(data.participants);
      if (data.participants && data.participants.length >= 2) {
        setMeetingState("active");
      }
    });

    // ---- Room participants (initial list) ----
    socket.on("room-participants", (data) => {
      console.log("Room participants:", data);
      setParticipantCount(data.participants?.length || 1);
      extractPeers(data.participants);
      if (data.participants && data.participants.length >= 2) {
        setMeetingState("active");
      } else {
        // First participant - show waiting state briefly then active
        setTimeout(() => setMeetingState("active"), 2000);
      }
    });

    // ---- Meeting active (both joined) ----
    socket.on("meeting-active", () => {
      console.log("Meeting active - both participants joined");
      setMeetingState("active");
    });

    // ---- Receive chat message ----
    socket.on("receive-message", (data) => {
      // Ignore messages from ourselves (safety net against server echo-back)
      if (data.socketId === socket.id) return;
      // Deduplicate: ignore if we already have a matching message from the same source
      const newMsg = {
        sender: data.role === "doctor" ? "Doctor" : "Patient",
        text: data.text,
        timestamp: data.timestamp || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        type: data.type || "text",
        fromSocket: data.socketId,
      };
      setMessages((prev) => {
        // Prevent duplicate: check if last message with same sender + text + socket already exists
        const lastMsg = prev[prev.length - 1];
        if (lastMsg &&
            lastMsg.fromSocket === data.socketId &&
            lastMsg.sender === newMsg.sender &&
            lastMsg.text === newMsg.text &&
            Math.abs(new Date(lastMsg.timestamp) - new Date(newMsg.timestamp)) < 500) {
          return prev;
        }
        return [...prev, newMsg];
      });
    });

    // ---- Remote typing ----
    socket.on("user-typing", (data) => {
      if (data.isTyping) {
        setRemoteTyping(data.role);
      } else {
        setRemoteTyping(null);
      }
    });

    // ---- Receive file ----
    socket.on("receive-file", (data) => {
      const newFile = {
        id: Date.now().toString(),
        name: data.name,
        size: data.size,
        type: data.type || "application/octet-stream",
        url: data.url,
        uploadDate: data.uploadDate || new Date().toISOString(),
        uploadedBy: data.uploadedBy || data.role,
      };
      setFiles((prev) => [...prev, newFile]);
    });

    // ---- Participant left ----
    socket.on("participant-left", (data) => {
      console.log("Participant left:", data);
      const newCount = data.participants?.length || 0;
      setParticipantCount(newCount);
      extractPeers(data.participants);

      // If we dropped below 2 participants, tear down the stale peer
      // connection so a fresh WebRTC handshake happens when the other
      // participant rejoins the room.
      if (newCount < 2 && peerConnectionRef.current) {
        try {
          peerConnectionRef.current.close();
        } catch {}
        peerConnectionRef.current = null;
        activePeerSocketIdRef.current = null;
        remoteMediaStreamRef.current = null;
        pendingIceCandidatesRef.current = [];
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        setIsWebRTCConnected(false);
        setRemoteStream(null);
      }
      if (newCount < 2) {
        peerSocketIdRef.current = null;
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      }
    });

    // ---- WebRTC: receive offer (I am the ANSWERER) ----
    socket.on("webrtc-offer", async ({ offer, from, to }) => {
      if (from === socket.id) return; // ignore own messages
      if (to && to !== socket.id) return;
      if (peerSocketIdRef.current && from !== peerSocketIdRef.current) return;
      console.log("Received WebRTC offer (I am the ANSWERER)", {
        myRole: userType,
        peerRole: from,
      });
      try {
        // Wait (up to ~5s) for this side's local camera/mic to become ready
        // before answering. Without this, a slow audio-only ("Call") user
        // would never connect and the two parties could not talk.
        let waitedMs = 0;
        for (let i = 0; i < 40 && !localStreamRef.current; i++) {
          await new Promise((r) => setTimeout(r, 250));
          waitedMs += 250;
        }
        if (!localStreamRef.current) {
          console.error(
            `[WebRTC-DIAG] ANSWERER RETRY NEEDED: no local media after ${waitedMs}ms`,
          );
          if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = setTimeout(() => {
            if (localStreamRef.current && peerSocketIdRef.current === from) {
              socket.emit("webrtc-offer-retry", { meetingId: mid, to: from });
            }
          }, 1000);
          return;
        }
        const localAudio = localStreamRef.current.getAudioTracks();
        const localVideo = localStreamRef.current.getVideoTracks();
        console.log("[WebRTC-DIAG] Answerer media state before answer", {
          audioTracks: localAudio.length,
          videoTracks: localVideo.length,
          audioEnabled: localAudio[0]?.enabled,
        });
        const pc = createPeerConnection(from);
        const offerFingerprint = JSON.stringify([from, offer?.type, offer?.sdp]);
        if (pc.signalingState === "stable" && activeOfferFingerprintRef.current === offerFingerprint) {
          return;
        }
        if (pc.signalingState !== "stable" && pc.signalingState !== "have-remote-offer") return;
        activeOfferFingerprintRef.current = offerFingerprint;
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIceCandidates(pc);
        // Tracks are attached *after* the remote description so the transceivers
        // created above are already matched to the offered m-lines; the answer
        // then advertises sendrecv instead of silently staying recvonly.
        await attachLocalTracks(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        // Self-check: if our audio m-line can only *receive* while we hold a live
        // microphone, the peer will never hear us - ask the offerer for a fresh
        // offer instead of leaving the call silent in that direction.
        const answeredLines = logTransceivers("answerer after setLocalDescription", pc);
        const answeredAudio = answeredLines.find((line) => line.kind === "audio");
        const answererMic = localStreamRef.current
          ?.getAudioTracks()
          .find((track) => track.readyState === "live");
        if (
          answeredAudio?.currentDirection === "recvonly" &&
          answererMic &&
          audioRepairRef.current !== from
        ) {
          audioRepairRef.current = from;
          console.warn(
            "[WebRTC-DIAG] answerer audio m-line is recvonly - requesting a fresh offer",
          );
          socket.emit("webrtc-offer-retry", { meetingId: mid, to: from });
        }
        socket.emit("webrtc-answer", { meetingId: mid, answer, to: from });
      } catch (err) {
        console.error("Error handling WebRTC offer:", err);
      }
    });

    // ---- WebRTC: receive answer (I am the OFFERER) ----
    socket.on("webrtc-answer", async ({ answer, from, to }) => {
      if (from === socket.id) return;
      if (to && to !== socket.id) return;
      if (peerSocketIdRef.current && from !== peerSocketIdRef.current) return;
      console.log("Received WebRTC answer (I am the OFFERER)", {
        myRole: userType,
        peerRole: from,
      });
      try {
        const pc = peerConnectionRef.current;
        if (pc && pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await flushPendingIceCandidates(pc);
          // Self-check: the answer must let us *send* audio. If the negotiated
          // direction came back recvonly while we hold a live microphone, the
          // peer hears nothing; renegotiate once with an explicit sendrecv.
          const negotiatedLines = logTransceivers("offerer after answer", pc);
          const negotiatedAudio = negotiatedLines.find((line) => line.kind === "audio");
          const offererMic = localStreamRef.current
            ?.getAudioTracks()
            .find((track) => track.readyState === "live");
          if (
            negotiatedAudio?.currentDirection === "recvonly" &&
            offererMic &&
            audioRepairRef.current !== from
          ) {
            audioRepairRef.current = from;
            const audioTransceiver = findTransceiver(pc, "audio");
            if (audioTransceiver) {
              audioTransceiver.direction = "sendrecv";
              await attachLocalTracks(pc);
              const repairedOffer = await pc.createOffer();
              await pc.setLocalDescription(repairedOffer);
               getSocket().emit("webrtc-offer", { meetingId: mid, offer: repairedOffer, to: from });
              console.warn("[WebRTC-DIAG] audio m-line was recvonly - renegotiated to sendrecv");
            }
          }
        }
      } catch (err) {
        console.error("Error handling WebRTC answer:", err);
      }
    });

    // ---- WebRTC: receive ICE candidate ----
    // Trickle-ICE race guard: candidates can arrive before the remote SDP
    // description is set (InvalidStateError). Buffer them and flush once the
    // offer/answer has been applied above.
    socket.on("webrtc-ice-candidate", async ({ candidate, from, to }) => {
      if (from === socket.id) return;
      if (to && to !== socket.id) return;
      if (peerSocketIdRef.current && from !== peerSocketIdRef.current) return;
      try {
        const pc = peerConnectionRef.current;
        if (!pc || !candidate) return;
        if (!pc.remoteDescription) {
          pendingIceCandidatesRef.current.push(candidate);
          console.log(
            `[WebRTC-DIAG] Buffered ICE candidate (remote SDP not set yet). Total buffered: ${pendingIceCandidatesRef.current.length}`,
          );
          return;
        }
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        // In case of a race already past the guard, buffer instead of dropping.
        if (err?.name === "InvalidStateError" || pc?.remoteDescription === null) {
          pendingIceCandidatesRef.current.push(candidate);
          console.warn(
            "[WebRTC-DIAG] addIceCandidate failed early - buffered instead of dropped",
            err.message,
          );
        } else {
          console.error("Error adding ICE candidate:", err);
        }
      }
    });

    // ---- Participant camera toggle notification ----
    socket.on("participant-camera-toggle", (data) => {
      console.log("Participant camera toggle:", data);
      // Update the remote video state
      setRemoteVideoOn(data.isVideoOn);
      // Blank the remote <video> element immediately when their camera turns off
      if (!data.isVideoOn && remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = null;
      }
      // Show a toast notification
      const displayName = data.role === "doctor"
        ? doctorDisplayName(consultation?.doctorDetails?.name) || "Doctor"
        : consultation?.name || "Patient";
      const message = data.isVideoOn
        ? `${displayName} turned on camera`
        : `${displayName} turned off camera`;
      const icon = data.isVideoOn ? "📷" : "📷❌";
      // Clear any existing toast timer
      if (cameraToastTimerRef.current) {
        clearTimeout(cameraToastTimerRef.current);
      }
      setCameraToast({ icon, message });
      // Auto-dismiss after 3 seconds
      cameraToastTimerRef.current = setTimeout(() => {
        setCameraToast(null);
      }, 3000);
    });
    socket.on("participant-media-change", handleParticipantMediaChange);

    // ---- Offerer: the answerer asked for a fresh offer ----
    // Emitted when the answering side had no live local media within its 10s
    // window; the original offer is already stale, so rebuild and re-offer
    // instead of leaving the call permanently one-way/silent.
    socket.on("webrtc-offer-retry", ({ to, from } = {}) => {
      if (to && to !== socket.id) return;
      if (from && peerSocketIdRef.current && from !== peerSocketIdRef.current) return;
      console.log("[WebRTC-DIAG] Peer requested a fresh WebRTC offer");
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
        activePeerSocketIdRef.current = null;
      }
      pendingIceCandidatesRef.current = [];
      activeOfferFingerprintRef.current = null;
      remoteMediaStreamRef.current = null;
      setIsWebRTCConnected(false);
      setRemoteStream(null);
      const retryPeerId = peerSocketIdRef.current;
      if (!retryPeerId) return;
      // Bounce peerSocketId so the offer effect re-runs from scratch.
      peerSocketIdRef.current = null;
      setPeerSocketId(null);
      setTimeout(() => {
        peerSocketIdRef.current = retryPeerId;
        setPeerSocketId(retryPeerId);
      }, 0);
    });

    return () => {
      // Close peer connection
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
      }
      if (cameraToastTimerRef.current) {
        clearTimeout(cameraToastTimerRef.current);
      }
      socket.off("connect", handleConnect);
      socket.off("participant-joined");
      socket.off("room-participants");
      socket.off("meeting-active");
      socket.off("receive-message");
      socket.off("user-typing");
      socket.off("receive-file");
      socket.off("participant-left");
      socket.off("participant-media-change", handleParticipantMediaChange);
      socket.off("participant-camera-toggle");
      socket.off("webrtc-offer-retry");
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (iceDisconnectedTimerRef.current) {
        clearTimeout(iceDisconnectedTimerRef.current);
        iceDisconnectedTimerRef.current = null;
      }
    };
  }, [mid, userType, isDoctor, consultation]);

  // Cleanup socket on unmount
  useEffect(() => {
    return () => {
      const socket = socketRef.current;
      if (socket && socket.connected) {
        socket.emit("leave-room", { meetingId: mid });
      }
    };
  }, [mid]);

  // ---- Create RTCPeerConnection helper ----
  const createPeerConnection = useCallback((peerId = peerSocketId) => {
    if (peerConnectionRef.current && activePeerSocketIdRef.current === peerId) {
      return peerConnectionRef.current;
    }
    if (peerConnectionRef.current) peerConnectionRef.current.close();
    peerGenerationRef.current += 1;
    activeOfferFingerprintRef.current = null;
    pendingIceCandidatesRef.current = [];
    remoteMediaStreamRef.current = new MediaStream();
    // New connection = new negotiation: allow one repair attempt per PC.
    audioRepairRef.current = null;

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    });

    const localStream = localStreamRef.current;
    const audioTrack = localStream?.getAudioTracks().find((track) => track.readyState === "live");
    const videoTrack = localStream?.getVideoTracks().find((track) => track.readyState === "live");
    // Transceivers are created explicitly so both m-lines always exist, then the
    // local tracks are replaced in. attachLocalTracks() fills in any sender that
    // had no live track at creation time (see the offer/answer paths).
    // Both are created `sendrecv` even when we hold no track yet: a `recvonly`
    // m-line can never start sending after the SDP is built (that needs a fresh
    // offer), which is what left one direction permanently silent when the peer
    // connection was created before getUserMedia resolved.
    const audioTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    if (audioTrack) attachTrack(audioTransceiver, audioTrack, localStream);
    if (!isAudioOnly) {
      const videoTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
      if (videoTrack) attachTrack(videoTransceiver, videoTrack, localStream);
    }
    console.log("[WebRTC-DIAG] local transceivers", {
      audio: { track: audioTrack?.readyState || "none", enabled: audioTrack?.enabled ?? false },
      video: { track: videoTrack?.readyState || "none", enabled: videoTrack?.enabled ?? false },
    });

    // Handle incoming remote stream
    pc.ontrack = (event) => {
      const incomingTrack = event.track;
      if (!incomingTrack) return;
      // Prefer the stream advertised in the SDP (a=msid): it already groups the
      // remote audio + video and is what Safari/iOS binds the sink element to.
      // Fall back to our own container when the peer sent a stream-less track.
      const incomingStream =
        event.streams?.[0] || remoteMediaStreamRef.current || new MediaStream();
      remoteMediaStreamRef.current = incomingStream;
      if (!incomingStream.getTracks().some((track) => track.id === incomingTrack.id)) {
        incomingStream.addTrack(incomingTrack);
      }
      console.log("[WebRTC-DIAG] ontrack fired", {
        hasRemoteStream: true,
        fromSdpStream: Boolean(event.streams?.[0]),
        audioTrackCount: incomingStream.getAudioTracks().length,
        videoTrackCount: incomingStream.getVideoTracks().length,
        myRole: isDoctor ? "doctor" : "patient",
      });
      // A real incoming track is authoritative for the remote UI: never leave a
      // permanent "Camera Off" placeholder just because a socket event was lost.
      if (incomingTrack.kind === "video") setRemoteVideoOn(true);
      if (incomingTrack.kind === "audio" && incomingTrack.enabled !== false) setRemoteAudioOn(true);
      setRemoteStream(incomingStream);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = incomingStream;
      }
      // The hidden <audio> sink is driven by the [remoteStream] effect below so
      // there is exactly one element per stream playing remote audio.
      setIsWebRTCConnected(true);

      // Keep remote camera/mic UI state in sync with the actual incoming tracks
      incomingTrack.addEventListener("ended", () => console.warn(`[WebRTC-DIAG] remote ${incomingTrack.kind} track ended`), { once: true });
      if (incomingTrack.kind === "audio") {
        incomingTrack.addEventListener("mute", () => console.warn("Remote audio track muted by transport"));
        incomingTrack.addEventListener("unmute", () => setRemoteAudioPlaybackError(false));
      }
    };

    // Send ICE candidates to the other peer
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const socket = getSocket();
        socket.emit("webrtc-ice-candidate", {
          meetingId: mid,
          candidate: event.candidate,
          to: peerId,
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      const iceState = pc.iceConnectionState;
      console.log("ICE connection state:", iceState);
      if (iceState === "connected" || iceState === "completed") {
        if (iceDisconnectedTimerRef.current) {
          clearTimeout(iceDisconnectedTimerRef.current);
          iceDisconnectedTimerRef.current = null;
        }
        // DIAGNOSTIC: when we reach "connected", report which local tracks our
        // peer connection is actually sending (kind + live state).
        const senders = pc.getSenders().map((s) => ({
          kind: s.track?.kind || "null",
          label: s.track?.label || "",
          state: s.track?.readyState || "none",
          muted: s.track?.muted ?? "?",
        }));
        console.log("[WebRTC-DIAG] Connected. Local senders:", senders);
        return;
      }
      if (iceState === "disconnected") {
        // Transient on Wi-Fi handovers / mobile networks. Tearing the peer
        // connection down here (as before) killed the audio mid-call, so give
        // ICE a few seconds to recover and only then restart it.
        if (iceDisconnectedTimerRef.current) clearTimeout(iceDisconnectedTimerRef.current);
        iceDisconnectedTimerRef.current = setTimeout(() => {
          if (peerConnectionRef.current !== pc || pc.iceConnectionState !== "disconnected") return;
          console.warn("[WebRTC-DIAG] ICE still disconnected - restarting ICE");
          try {
            pc.restartIce();
          } catch (err) {
            console.error("[WebRTC-DIAG] restartIce failed:", err);
          }
        }, 4000);
        return;
      }
      if (iceState === "failed") {
        console.warn("[WebRTC-DIAG] ICE connection failed; resetting peer state");
        if (iceDisconnectedTimerRef.current) {
          clearTimeout(iceDisconnectedTimerRef.current);
          iceDisconnectedTimerRef.current = null;
        }
        if (peerConnectionRef.current === pc) {
          peerConnectionRef.current = null;
          activePeerSocketIdRef.current = null;
          pendingIceCandidatesRef.current = [];
          remoteMediaStreamRef.current = null;
          setIsWebRTCConnected(false);
          setRemoteStream(null);
          if (participantCount >= 2 && localStreamRef.current && peerSocketIdRef.current) {
            if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
            const reconnectPeerId = peerSocketIdRef.current;
            reconnectTimerRef.current = setTimeout(() => {
              setPeerSocketId(null);
              peerSocketIdRef.current = null;
              setTimeout(() => {
                peerSocketIdRef.current = reconnectPeerId;
                setPeerSocketId(reconnectPeerId);
              }, 0);
            }, 500);
          }
        }
        pc.close();
      }
    };

    peerConnectionRef.current = pc;
    activePeerSocketIdRef.current = peerId;
    return pc;
  }, [mid, isDoctor, isAudioOnly, peerSocketId, participantCount]);

  // ---- Attach/replace our local tracks on an existing peer connection ----
  // Needed when the connection was created before getUserMedia resolved (e.g.
  // the answerer), or when a device is (re)acquired mid-call. The transceivers
  // and m-lines already exist, so replacing a sender track needs no
  // renegotiation — it just makes the previously silent m-line carry audio.
  const attachLocalTracks = useCallback(async (pc = peerConnectionRef.current) => {
    const stream = localStreamRef.current;
    if (!pc || !stream || pc.signalingState === "closed") return;
    const audioTrack = stream.getAudioTracks().find((t) => t.readyState === "live");
    const videoTrack = stream.getVideoTracks().find((t) => t.readyState === "live");
    for (const transceiver of pc.getTransceivers()) {
      if (transceiver.stopped) continue;
      const kind = transceiverKind(transceiver);
      const track = kind === "audio" ? audioTrack : kind === "video" ? videoTrack : null;
      if (!track) continue;
      // A `recvonly` m-line has to be flipped *before* it is negotiated, i.e.
      // while there is no local description yet. The old guard also required
      // `!remoteDescription`, which is never true on the answerer once the offer
      // has been applied - so the flip was dead code. `have-remote-offer` is the
      // safe window on that side: the answer (the SDP) has not been built yet.
      if (
        transceiver.direction === "recvonly" &&
        (!pc.localDescription || pc.signalingState === "have-remote-offer")
      ) {
        transceiver.direction = "sendrecv";
      }
      // Always (re)apply: replaceTrack with the same track is a no-op, and this
      // guarantees `setStreams` (the SDP msid) has been applied before the
      // offer/answer is built.
      await attachTrack(transceiver, track, stream);
    }
    console.log(
      "[WebRTC-DIAG] attachLocalTracks",
      pc.getSenders().map((s) => ({
        kind: s.track?.kind || "null",
        state: s.track?.readyState || "none",
        muted: s.track?.muted ?? "?",
      })),
    );
  }, []);

  // ---- Microphone watchdog ----
  // A getUserMedia audio track can be `live` + `enabled: true` yet `muted: true`
  // (another app grabbed the device, the OS input is muted, permission flapped).
  // The browser then transmits pure silence while every indicator says "on",
  // which is indistinguishable from a broken peer connection. Re-acquire the
  // device when a mute outlives the grace period.
  const watchMic = useCallback(
    (initialTrack) => {
      const arm = (track) => {
        if (!track || typeof track.addEventListener !== "function") return;
        if (watchedMicTracksRef.current.has(track)) return;
        watchedMicTracksRef.current.add(track);
        const onMute = () => {
          console.warn("[WebRTC-DIAG] local mic went mute", {
            readyState: track.readyState,
            enabled: track.enabled,
          });
          setTimeout(async () => {
            // Recovered on its own, or the track is gone (call ended): nothing to do.
            if (track.readyState === "ended" || !track.muted) return;
            try {
              const freshStream = await navigator.mediaDevices.getUserMedia({ audio: true });
              const freshTrack = freshStream.getAudioTracks()[0];
              if (!freshTrack) return;
              freshTrack.enabled = true;
              const stream = localStreamRef.current;
              if (stream) {
                stream.getAudioTracks().forEach((existing) => {
                  if (existing !== freshTrack) {
                    stream.removeTrack(existing);
                    existing.stop();
                  }
                });
                stream.addTrack(freshTrack);
              } else {
                localStreamRef.current = freshStream;
              }
              arm(freshTrack);
              setIsAudioOn(true);
              await attachLocalTracks();
              const socket = getSocket();
              if (mid) socket.emit("media-state-change", { meetingId: mid, type: "audio", value: true });
              console.log("[WebRTC-DIAG] local mic re-acquired and re-attached");
            } catch (err) {
              console.error("[WebRTC-DIAG] mic re-acquire failed:", err);
            }
          }, 3000);
        };
        track.addEventListener("mute", onMute);
        track.addEventListener("unmute", () =>
          console.log("[WebRTC-DIAG] local mic unmute event"),
        );
      };
      arm(initialTrack);
    },
    [attachLocalTracks, mid],
  );

  // Arm the watchdog for whatever microphone we currently hold.
  useEffect(() => {
    if (!localMediaReady) return;
    const track = localStreamRef.current?.getAudioTracks().find((t) => t.readyState === "live");
    if (track) watchMic(track);
  }, [localMediaReady, meetingState, watchMic]);

  // ---- Initialize local camera/mic ----
  // Video consultations request camera + mic.
  // Call / audio-only consultations request audio only (no camera)
  // so doctor & patient can still talk to each other in the same room.
  useEffect(() => {
    if (meetingState !== "active") return;
    const attempt = (mediaAttemptRef.current += 1);
    const isCurrent = () => mediaAttemptRef.current === attempt;
    const initMedia = async () => {
      const env = detectMediaEnvironment();
      // Report the real cause instead of one generic toast; the banner keeps it
      // on screen with a retry, because permissions are often fixed without a
      // reload (and an in-app browser needs to be left entirely).
      const failWith = (err) => {
        logMediaDiagnostics(env, err);
        setIsVideoOn(false);
        setIsAudioOn(false);
        setLocalMediaReady(false);
        setMediaIssue(describeMediaError(err, env));
        if (cameraToastTimerRef.current) clearTimeout(cameraToastTimerRef.current);
        setCameraToast({
          icon: "⚠️",
          message: "No camera or microphone access - continuing in listen-only mode",
        });
        cameraToastTimerRef.current = setTimeout(() => setCameraToast(null), 6000);
      };
      if (!env.canUseMedia) {
        // Calling getUserMedia here would only throw a TypeError that looks like a
        // device fault; the environment itself (http link / WebView) is the cause.
        failWith(null);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia(
          isAudioOnly ? { video: false, audio: true } : { video: true, audio: true }
        );
        if (!isCurrent()) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getTracks().forEach((track) => {
          if (track.readyState === "live") track.enabled = true;
        });
        localStreamRef.current = stream;
        const audioTrack = stream.getAudioTracks()[0];
        const audioEnabled = Boolean(audioTrack && audioTrack.readyState === "live" && audioTrack.enabled);
        const videoTrack = stream.getVideoTracks()[0];
        const videoEnabled = Boolean(videoTrack && videoTrack.readyState === "live" && videoTrack.enabled);
        setIsAudioOn(audioEnabled);
        setIsVideoOn(videoEnabled);
        const socket = getSocket();
        if (mid) {
          socket.emit("media-state-change", { meetingId: mid, type: "audio", value: audioEnabled });
          socket.emit("media-state-change", { meetingId: mid, type: "video", value: videoEnabled });
        }
        if (isAudioOnly) {
          setIsVideoOn(false);
        }
        if (!isAudioOnly && localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        setLocalMediaReady(true);
        setMediaIssue(null);
        // If a peer connection was already created without media (rare race),
        // push the now-live tracks into its senders.
        await attachLocalTracks();
      } catch (err) {
        console.error("getUserMedia error:", err);
        // A camera-less or permission-denied desktop should still record (and
        // still consult): retry mic-only before giving up on local media.
        if (!isAudioOnly) {
          try {
            const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            if (!isCurrent()) {
              audioOnlyStream.getTracks().forEach((t) => t.stop());
              return;
            }
            audioOnlyStream.getTracks().forEach((track) => {
              if (track.readyState === "live") track.enabled = true;
            });
            localStreamRef.current = audioOnlyStream;
            setIsVideoOn(false);
            const audioTrack = audioOnlyStream.getAudioTracks()[0];
            const audioEnabled = Boolean(audioTrack && audioTrack.readyState === "live" && audioTrack.enabled);
            setIsAudioOn(audioEnabled);
            const socket = getSocket();
            if (mid) {
              socket.emit("media-state-change", { meetingId: mid, type: "audio", value: audioEnabled });
              socket.emit("media-state-change", { meetingId: mid, type: "video", value: false });
            }
            setLocalMediaReady(true);
            setMediaIssue(null);
            await attachLocalTracks();
            if (cameraToastTimerRef.current) clearTimeout(cameraToastTimerRef.current);
            setCameraToast({
              icon: "🎙️",
              message: "Camera unavailable - continuing with microphone only",
            });
            cameraToastTimerRef.current = setTimeout(() => setCameraToast(null), 4000);
            return;
          } catch (audioErr) {
            console.error("getUserMedia audio-only fallback error:", audioErr);
            // The mic-only retry is the last thing that failed, so it is the most
            // accurate description of what the user has to fix.
            failWith(audioErr || err);
            return;
          }
        }
        failWith(err);
      }
    };
    initMedia();
    return () => {
      // Invalidate the in-flight run before stopping tracks: otherwise a late
      // getUserMedia resolution would re-populate `localStreamRef` with a stream
      // this cleanup has already passed (iOS then throws NotReadableError for the
      // next attempt).
      if (mediaAttemptRef.current === attempt) mediaAttemptRef.current += 1;
      setLocalMediaReady(false);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        // Leaving a stopped stream in the ref is what made the mic button look
        // alive while doing nothing: toggles found tracks that were already dead.
        localStreamRef.current = null;
      }
    };
  }, [meetingState, isAudioOnly, mediaRetry]);

  // ---- Re-assign stream to local video element when toggling camera on/off ----
  // This ensures the newly mounted <video> element gets the stream after re-enabling camera
  useEffect(() => {
    if (isVideoOn && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [isVideoOn]);

  // ---- Re-assign stream to remote video element when remote camera turns back on ----
  // Remote video element remounts when the ternary switches from placeholder to <video>
  // - and the whole room remounts when `meetingState` leaves "connecting" - so the
  // stream is re-bound on those transitions too, not only when it first arrives.
  useEffect(() => {
    if (remoteVideoOn && remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteVideoOn, remoteStream, meetingState, isAudioOnly]);

  // ---- Re-assign stream to the dedicated remote audio sink ----
  // THIS was the cause of the one-way audio: the sink element only exists once the
  // room (not the "connecting" screen) renders, but the effect depended on
  // `remoteStream` alone. When the peer's track arrived during the 2s connecting
  // window the effect ran with a null ref, did nothing, and never ran again once
  // the element mounted - so that side stayed permanently deaf, in whichever
  // direction the timing happened to fall. `meetingState`/`isAudioOnly` are in the
  // dependency list so the (re)mounted element always gets the stream.
  useEffect(() => {
    const element = remoteAudioRef.current;
    if (!element || !remoteStream) return;
    element.srcObject = remoteStream;
    // Belt and braces: a muted or zero-volume sink plays nothing at all.
    element.muted = false;
    element.volume = 1;
    element.play().then(
      () => setRemoteAudioPlaybackError(false),
      (err) => {
        console.error("Remote audio playback failed:", err);
        setRemoteAudioPlaybackError(true);
      },
    );
  }, [remoteStream, meetingState, isAudioOnly]);

  // Autoplay can still be blocked until the page gets a gesture (iOS Safari only
  // honours a gesture *inside* the handler), so retry from every plausible one.
  useEffect(() => {
    if (!remoteStream) return undefined;
    const retryPlayback = () => {
      const element = remoteAudioRef.current;
      if (!element) return;
      element.muted = false;
      element.play().then(
        () => setRemoteAudioPlaybackError(false),
        () => {},
      );
    };
    const gestureEvents = ["pointerdown", "click", "keydown", "touchstart", "visibilitychange"];
    gestureEvents.forEach((event) => document.addEventListener(event, retryPlayback));
    return () =>
      gestureEvents.forEach((event) => document.removeEventListener(event, retryPlayback));
  }, [remoteStream]);

  // ---- Both participants present: make sure OUR microphone is actually open ----
  // A track can come back `enabled: false` (the previous session's mute toggled it,
  // the OS muted the input) while every UI indicator says "on"; the peer then gets
  // silence. Once per peer, guarantee the mic is open and re-attached. Guarded by
  // `micOpenedForRef` and only after a live track is found, so a deliberate mute
  // afterwards still works and a missing microphone is not marked as handled.
  useEffect(() => {
    if (participantCount < 2 || !peerSocketId || !localMediaReady) return;
    if (micOpenedForRef.current === peerSocketId) return;
    const track = localStreamRef.current
      ?.getAudioTracks()
      .find((candidate) => candidate.readyState === "live");
    if (!track) return;
    micOpenedForRef.current = peerSocketId;
    if (!track.enabled) {
      console.warn("[WebRTC-DIAG] local mic was disabled - re-enabling for the call");
      track.enabled = true;
    }
    setIsAudioOn(true);
    const socket = getSocket();
    if (mid) socket.emit("media-state-change", { meetingId: mid, type: "audio", value: true });
    watchMic(track);
    attachLocalTracks().catch((err) =>
      console.error("[WebRTC-DIAG] re-attaching local tracks failed:", err),
    );
  }, [participantCount, peerSocketId, localMediaReady, mid, watchMic, attachLocalTracks]);

  // ---- One-shot media probe ----
  // After the call is up, print how much audio is actually flowing in each
  // direction. `packetsSent` proves the peer should hear us, `packetsReceived`
  // that we should hear the peer - the two numbers that tell a microphone problem
  // apart from a playback problem without a packet capture.
  useEffect(() => {
    if (!isWebRTCConnected) return undefined;
    const timer = setTimeout(async () => {
      const pc = peerConnectionRef.current;
      if (!pc || pc.signalingState === "closed") return;
      logTransceivers("connected transceivers", pc);
      try {
        const report = await pc.getStats();
        const audioStats = { outbound: null, inbound: null };
        report.forEach((stat) => {
          if (stat.type === "outbound-rtp" && stat.kind === "audio") {
            audioStats.outbound = {
              packetsSent: stat.packetsSent ?? 0,
              bytesSent: stat.bytesSent ?? 0,
            };
          }
          if (stat.type === "inbound-rtp" && stat.kind === "audio") {
            audioStats.inbound = {
              packetsReceived: stat.packetsReceived ?? 0,
              bytesReceived: stat.bytesReceived ?? 0,
              audioLevel: stat.audioLevel ?? null,
            };
          }
        });
        console.log("[WebRTC-DIAG] audio flow", {
          role: isDoctor ? "doctor" : "patient",
          ...audioStats,
        });
      } catch (err) {
        console.error("[WebRTC-DIAG] getStats failed:", err);
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [isWebRTCConnected, isDoctor]);

  // ---- Two-way audio watchdog ----
  // Every guarantee for audio above runs *once*, at negotiation time (answerer
  // self-check, offerer self-check, attachLocalTracks). If a direction dies a
  // moment later - a `recvonly` audio m-line, a sender whose track was replaced by
  // the OS/iOS audio session, a Safari re-negotiation - nothing re-checks it, so
  // one side hears the other and stays permanently unheard. That is the reported
  // "doctor reaches the patient, patient never reaches the doctor".
  // Sample the RTP counters and rebuild the negotiation through the paths that
  // already exist (local reset when we are the designated offerer, otherwise the
  // `webrtc-offer-retry` relay). 3s of audio is ~150 packets, so a delta of 0 is a
  // dead direction, never jitter. The same loop also rescues a handshake that never
  // completed at all (microphone granted after the offerer gave up waiting).
  useEffect(() => {
    if (participantCount < 2 || !mid || !peerSocketId) return undefined;
    let sent = 0;
    let received = 0;
    let ticks = 0;
    let stalls = 0;
    let stopped = false;
    if (twoWayRepairRef.current.peer !== peerSocketId) {
      twoWayRepairRef.current = { peer: peerSocketId, count: 0, gaveUp: false };
    }

    const readAudioPackets = async (pc) => {
      const report = await pc.getStats();
      let out = 0;
      let inc = 0;
      report.forEach((stat) => {
        if (stat.type === "outbound-rtp" && stat.kind === "audio") out += stat.packetsSent || 0;
        if (stat.type === "inbound-rtp" && stat.kind === "audio") inc += stat.packetsReceived || 0;
      });
      return { out, inc };
    };

    const repair = (direction) => {
      const iAmOfferer = Boolean(
        mySocketId && peerSocketId && String(mySocketId) < String(peerSocketId),
      );
      // A handshake that never completed is the answerer's to escalate: it asks for
      // a fresh offer through the relay and the offerer answers by re-offering. An
      // offerer that tore its own pending offer down here would keep resetting a
      // call the answerer was about to accept.
      if (direction === "stalled" && iAmOfferer) return;
      if (twoWayRepairRef.current.count >= 2) {
        if (!twoWayRepairRef.current.gaveUp) {
          twoWayRepairRef.current.gaveUp = true;
          console.warn(`[WebRTC-DIAG] watchdog gave up repairing ${direction} after 2 attempts`);
        }
        return;
      }
      twoWayRepairRef.current.count += 1;
      console.warn(
        `[WebRTC-DIAG] watchdog repair: ${direction} (attempt ${twoWayRepairRef.current.count})`,
      );
      if (iAmOfferer) {
        // Same reset the offer-retry handler performs: dropping the peer
        // connection and bouncing `peerSocketId` makes the offer effect build a
        // fresh SDP with sendrecv m-lines and the live tracks.
        if (peerConnectionRef.current) peerConnectionRef.current.close();
        peerConnectionRef.current = null;
        activePeerSocketIdRef.current = null;
        remoteMediaStreamRef.current = null;
        pendingIceCandidatesRef.current = [];
        setIsWebRTCConnected(false);
        setRemoteStream(null);
        const retryPeerId = peerSocketIdRef.current;
        peerSocketIdRef.current = null;
        setPeerSocketId(null);
        setTimeout(() => {
          peerSocketIdRef.current = retryPeerId;
          setPeerSocketId(retryPeerId);
        }, 0);
      } else if (mid) {
        getSocket().emit("webrtc-offer-retry", { meetingId: mid, to: peerSocketIdRef.current });
      }
    };

    const timer = setInterval(async () => {
      if (stopped) return;
      const pc = peerConnectionRef.current;
      const connected =
        pc &&
        pc.signalingState !== "closed" &&
        (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed");
      if (!connected) {
        // Stalled handshake: the answerer gives up on an offer after ~10s without
        // local media and only asks for a retry if the microphone happens to show
        // up within that extra second. Anyone who gets media later (or whose
        // permission prompt was answered late) then sits in a call where neither
        // side can hear anything and nothing re-offers. Recover it the same way.
        stalls += 1;
        if (stalls >= 4 && localMediaReady) {
          stalls = 0;
          repair("stalled");
        }
        return;
      }
      stalls = 0;
      if (pc.signalingState === "closed") return;
      let now = null;
      try {
        now = await readAudioPackets(pc);
      } catch (err) {
        console.error("[WebRTC-DIAG] watchdog getStats failed:", err);
        return;
      }
      if (!now) return;
      // First sample is the baseline; deltas are meaningless before it.
      if (sent === 0 && received === 0) {
        sent = now.out;
        received = now.inc;
        return;
      }
      const sentDelta = now.out - sent;
      const receivedDelta = now.inc - received;
      sent = now.out;
      received = now.inc;
      ticks += 1;

      // The negotiated audio m-line is the one with a mid; the transceivers
      // created up front stay unassociated (mid === null) and carry nothing.
      const audioLine =
        pc.getTransceivers().find(
          (transceiver) => transceiverKind(transceiver) === "audio" && transceiver.mid !== null,
        ) || null;
      const stream = localStreamRef.current;
      const mic = stream?.getAudioTracks().find((track) => track.readyState === "live");
      // A sender holding a stopped track looks "on" in the UI while sending
      // nothing - put the live track back before judging the direction.
      if (audioLine && mic && audioLine.sender?.track?.readyState !== "live") {
        console.warn("[WebRTC-DIAG] watchdog re-attaching the live mic to the negotiated sender");
        await attachTrack(audioLine, mic, stream);
      }

      // `currentDirection` is null until the SDP is applied; only judge a m-line
      // once the negotiated direction is known, otherwise every fresh call would
      // look "not sending" for one tick.
      const sending = audioLine?.currentDirection
        ? audioLine.currentDirection.includes("send")
        : null;
      if (mic?.enabled && sending === false) {
        repair("outbound");
        ticks = 0;
        sent = 0;
        received = 0;
        return;
      }
      if (mic?.enabled && sending === true && sentDelta === 0 && ticks >= 2) {
        repair("outbound");
        ticks = 0;
        sent = 0;
        received = 0;
        return;
      }
      if (remoteAudioOn && receivedDelta === 0 && ticks >= 2) {
        repair("inbound");
        ticks = 0;
        sent = 0;
        received = 0;
      }
    }, 3000);

    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [participantCount, mySocketId, peerSocketId, mid, localMediaReady, remoteAudioOn]);

  // ---- Initiate WebRTC (glare-free) when both participants + media are ready ----
  // Uses state (localMediaReady / mySocketId / peerSocketId) so React re-runs
  // this whenever media becomes ready or the peer joins the room, instead of
  // relying on a ref that never triggers a re-render.
  useEffect(() => {
    if (participantCount < 2 || !localMediaReady || !mySocketId || !peerSocketId) return;
    if (peerConnectionRef.current || isWebRTCConnected) return;

    // Deterministic initiator: only the participant with the smaller socket id
    // creates the offer. Exactly one offer is produced; the other answers.
    if (String(mySocketId) >= String(peerSocketId)) {
      console.log("Other peer will initiate the WebRTC offer.");
      return;
    }

    console.log("I initiate the WebRTC offer (smaller socket id)", {
      myRole: userType,
    });
    const timer = setTimeout(async () => {
      // Small settle time for tracks to attach to the stream.
      await new Promise((r) => setTimeout(r, 500));
      if (peerConnectionRef.current || !localStreamRef.current) return;
      try {
        const localAudio = localStreamRef.current.getAudioTracks();
        const localVideo = localStreamRef.current.getVideoTracks();
        console.log("[WebRTC-DIAG] Offerer media state before offer", {
          audioTracks: localAudio.length,
          videoTracks: localVideo.length,
          audioEnabled: localAudio[0]?.enabled,
        });
        const pc = createPeerConnection();
        // Guarantee the m-lines carry our live tracks before the SDP is built.
        await attachLocalTracks(pc);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        logTransceivers("offerer after setLocalDescription", pc);
        const socket = getSocket();
        socket.emit("webrtc-offer", { meetingId: mid, offer, to: peerSocketId });
        console.log("Sent WebRTC offer (initiator)");
      } catch (err) {
        console.error("Error creating WebRTC offer:", err);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [participantCount, localMediaReady, mySocketId, peerSocketId, createPeerConnection, mid, isWebRTCConnected]);

  // ---- Control Handlers ----
  // Only `live` tracks count: a stopped track left over from a previous attempt
  // would otherwise swallow the click (the button looked dead on the phone).
  const liveTracksOf = (kind) => {
    const stream = localStreamRef.current;
    if (!stream) return [];
    const tracks = kind === "audio" ? stream.getAudioTracks() : stream.getVideoTracks();
    return tracks.filter((track) => track.readyState === "live");
  };

  const toggleMic = async () => {
    const liveAudio = liveTracksOf("audio");
    if (liveAudio.length > 0) {
      const enable = !liveAudio[0].enabled;
      liveAudio.forEach((t) => (t.enabled = enable));
      setIsAudioOn(enable);
      const socket = getSocket();
      if (mid) socket.emit("media-state-change", { meetingId: mid, type: "audio", value: enable });
      return;
    }
    // No live microphone (permission refused, WebView blocked it, or the track
    // died): ask again here - inside the user's click - which is the only way this
    // button can help. A silently dead button is what "can't unmute" looked like.
    const env = detectMediaEnvironment();
    if (!env.canUseMedia) {
      logMediaDiagnostics(env, null);
      setMediaIssue(describeMediaError(null, env));
      return;
    }
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const newTrack = newStream.getAudioTracks()[0];
      if (!newTrack) {
        const noTrackErr = new Error("getUserMedia returned no audio track");
        noTrackErr.name = "NotFoundError";
        throw noTrackErr;
      }
      // Drop the dead tracks before adding the fresh one: two audio senders would
      // make the mute toggle fight itself (it reads the first track's state).
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          localStreamRef.current.removeTrack(track);
          track.stop();
        });
      } else {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.addTrack(newTrack);
      watchMic(newTrack);
      await attachLocalTracks();
      setIsAudioOn(true);
      setLocalMediaReady(true);
      setMediaIssue(null);
      const socket = getSocket();
      if (mid) socket.emit("media-state-change", { meetingId: mid, type: "audio", value: true });
    } catch (err) {
      console.error("Failed to re-acquire audio:", err);
      logMediaDiagnostics(env, err);
      setMediaIssue(describeMediaError(err, env));
    }
  };

  const toggleCamera = async () => {
    // Camera is not available for audio-only (Call) consultations
    if (isAudioOnly) return;

    const liveVideo = liveTracksOf("video");
    // "Camera off" also covers "no stream at all" / "track already dead", so the
    // button re-acquires instead of returning early and doing nothing.
    const cameraIsOn = isVideoOn && liveVideo.length > 0;
    const socket = getSocket();
    const pc = peerConnectionRef.current;

    if (cameraIsOn) {
      // Turn OFF: stop video tracks entirely (like Zoom/Meet behavior).
      // Remove tracks from the local stream and, importantly, replace the
      // outgoing WebRTC video track with null so the remote peer actually
      // stops receiving video (not just a UI placeholder).
      liveVideo.forEach((t) => {
        t.stop();
        localStreamRef.current.removeTrack(t);
      });
      setIsVideoOn(false);

      if (pc) {
        const videoTransceiver = pc
          .getTransceivers()
          .find((tr) => (tr.receiver?.track?.kind || tr.sender?.track?.kind) === "video");
        if (videoTransceiver) {
          await videoTransceiver.sender.replaceTrack(null).catch((err) =>
            console.error("replaceTrack(null) failed:", err),
          );
        }
      }

      if (mid) {
        socket.emit("media-state-change", { meetingId: mid, type: "video", value: false });
        socket.emit("camera-toggle", { meetingId: mid, isVideoOn: false, userId: userType });
      }
      return;
    }

    // Turn ON: re-acquire camera and send the new track via WebRTC
    const env = detectMediaEnvironment();
    if (!env.canUseMedia) {
      logMediaDiagnostics(env, null);
      setMediaIssue(describeMediaError(null, env));
      return;
    }
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ video: true });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) {
        const noTrackErr = new Error("getUserMedia returned no video track");
        noTrackErr.name = "NotFoundError";
        throw noTrackErr;
      }
      if (!localStreamRef.current) localStreamRef.current = new MediaStream();
      localStreamRef.current.addTrack(newVideoTrack);
      setIsVideoOn(true);
      setLocalMediaReady(true);
      setMediaIssue(null);

      // Replace the dead video track in the WebRTC peer connection with the new one
      if (pc) {
        const videoTransceiver = pc
          .getTransceivers()
          .find((tr) => (tr.receiver?.track?.kind || tr.sender?.track?.kind) === "video");
        if (videoTransceiver) {
          await attachTrack(videoTransceiver, newVideoTrack, localStreamRef.current);
          console.log("Replaced WebRTC video track with new camera feed");
        } else {
          // No video transceiver at all — add the track fresh
          pc.addTrack(newVideoTrack, localStreamRef.current);
        }
      }

      // Small delay to ensure React has mounted the <video> element
      setTimeout(() => {
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }, 50);
      if (mid) {
        socket.emit("media-state-change", { meetingId: mid, type: "video", value: true });
        socket.emit("camera-toggle", { meetingId: mid, isVideoOn: true, userId: userType });
      }
    } catch (err) {
      console.error("Failed to re-acquire camera:", err);
      logMediaDiagnostics(env, err);
      setMediaIssue(describeMediaError(err, env));
    }
  };

  const toggleHandRaise = () => {
    setIsHandRaised((prev) => {
      const newVal = !prev;
      const socket = getSocket();
      if (mid) socket.emit("media-state-change", { meetingId: mid, type: "handRaise", value: newVal });
      return newVal;
    });
  };

  // The clipboard API needs a secure context, so an http:// LAN link falls back to
  // the legacy command - the link is most needed exactly on the broken devices.
  const copyMeetingLink = async () => {
    const link = typeof window !== "undefined" ? window.location.href : "";
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(link);
        copied = true;
      }
    } catch (err) {
      console.warn("[media] clipboard write refused:", err);
    }
    if (!copied) {
      try {
        const field = document.createElement("textarea");
        field.value = link;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        copied = document.execCommand("copy");
        document.body.removeChild(field);
      } catch (err) {
        console.warn("[media] clipboard fallback failed:", err);
      }
    }
    if (cameraToastTimerRef.current) clearTimeout(cameraToastTimerRef.current);
    setCameraToast({
      icon: copied ? "🔗" : "⚠️",
      message: copied ? "Meeting link copied - open it in Chrome or Safari" : `Copy this link: ${link}`,
    });
    cameraToastTimerRef.current = setTimeout(() => setCameraToast(null), copied ? 4000 : 12000);
  };

  const endCall = () => {
    // Stop the recorder *before* the room switches to the ended screen: that
    // unmounts the live video elements the recorder paints from, and the upload
    // (which happens on stop) must start while the tab is still on the call.
    stopRecording();
    if (localStreamRef.current) localStreamRef.current.getTracks().forEach((t) => t.stop());
    setMeetingState("ended");
  };

  // Warn before closing the tab while the recording is still uploading - a
  // closed tab aborts the request and used to lose the whole consultation.
  useEffect(() => {
    if (!isUploading) return;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isUploading]);

  // ---- Chat ----
  const handleSendMessage = (text) => {
    const messageData = {
      text,
      sender: isDoctor ? "Doctor" : "Patient",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      type: "text",
    };
    // Add locally
    setMessages((prev) => [...prev, messageData]);
    // Send via socket
    const socket = getSocket();
    if (mid) socket.emit("send-message", { meetingId: mid, message: messageData });
  };

  // ---- File sharing ----
  const handleFileUpload = async (file, setProgress) => {
    const id = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setProgress((prev) => [...prev, { id, name: file.name, progress: 0 }]);
    try {
      const url = await uploadConsultationFile(file, { meetingId: mid });
      const newFile = {
        id,
        name: file.name,
        size: file.size,
        type: file.type || "application/octet-stream",
        url,
        uploadDate: new Date().toISOString(),
      };
      setFiles((prev) => [...prev, newFile]);
      const socket = getSocket();
      if (mid) socket.emit("file-shared", { meetingId: mid, fileData: newFile });
      setProgress((prev) => prev.filter((p) => p.id !== id));
    } catch (error) {
      console.error("Failed to upload consultation file:", error);
      setProgress((prev) => prev.map((p) => p.id === id
        ? { ...p, progress: 0, error: "Upload failed. Please try again." }
        : p));
    }
  };

  const handleFileDownload = (file) => {
    if (!file?.url || !/^https?:\/\//i.test(file.url)) return;
    const a = document.createElement("a");
    a.href = file.url;
    a.download = file.name;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const doctorName =
    doctorDisplayName(consultation?.doctorDetails?.name) || "Doctor";
  const doctorSpecialty = consultation?.doctorDetails?.speciality || "General";
  const patientName = consultation?.name || "Patient";

  // ---- Connecting Screen ----
  if (meetingState === "connecting") {
    return (
      <div className={styles.container}>
        <div className={styles.connectingScreen}>
          <div className={styles.connectingSpinner} />
          <div className={styles.connectingTitle}>Connecting to consultation...</div>
          <div className={styles.connectingSubtitle}>Please wait while we establish a secure connection</div>
        </div>
      </div>
    );
  }

  // ---- Ended Screen ----
  if (meetingState === "ended") {
    return (
      <div className={styles.container}>
        <div className={styles.endedScreen}>
          <div className={styles.endedIcon}>📞</div>
          <div className={styles.endedTitle}>Consultation Ended</div>
          <div className={styles.endedDuration}>Duration: {formattedTime}</div>
          {/* The recording is uploaded when the call stops, i.e. right here. Show
              its state and keep a retry within reach: this screen is the last
              thing the doctor sees before closing the tab. */}
          {isDoctor && (
            <div className={styles.recordingSaveState}>
              {isUploading && (
                <span className={styles.recordingSaveText}>
                  <span className={styles.recordingDot} />
                  Saving the consultation recording - keep this tab open…
                </span>
              )}
              {/* `endCall` stops the recorder first, so this covers the moment
                  between the click and the finalised blob. */}
              {isRecording && !isUploading && !isSaved && !hasError && (
                <span className={styles.recordingSaveText}>
                  <span className={styles.recordingDot} />
                  Finishing the recording…
                </span>
              )}
              {isSaved && (
                <span className={styles.recordingSaveText}>
                  ✅ Recording saved to this appointment
                </span>
              )}
              {hasError && (
                <span className={styles.recordingSaveText}>
                  ⚠️ {recordingError || "The recording could not be saved."}
                  <button type="button" className={styles.recordingRetry} onClick={retryUpload}>
                    Retry upload
                  </button>
                </span>
              )}
              {!isRecording && !isUploading && !isSaved && !hasError && (
                <span className={styles.recordingSaveText}>
                  No recording was saved for this consultation.
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---- Active Call Screen ----
  return (
    <div className={styles.container}>
      <div className={styles.mainLayout}>
        <div className={styles.videoArea}>
          {isAudioOnly ? (
            <>
              <div className={styles.meetingHeader}>
                <div className={styles.meetingInfo}>
                  <div className={styles.meetingTitle}>🎧 Audio Consultation</div>
                  <div className={styles.meetingId}>ID: {meetingId}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <div style={{ fontSize: 12, color: participantCount >= 2 ? "#2ed573" : "#ffa502" }}>
                    {participantCount >= 2 ? "🟢 Connected" : "🟡 Waiting..."}
                  </div>
                  <div className={styles.meetingTimer}>⏱️ {formattedTime}</div>
                  <RecordingIndicator isRecording={isRecording} isUploading={isUploading} isSaved={isSaved} hasError={hasError} error={recordingError} />
                </div>
              </div>
              {/* Hidden element required to play back the remote participant's
                  microphone during audio-only consultations. It must stay in
                  the render tree (display:none elements are not played by iOS
                  Safari), so it is moved off-screen instead. */}
              <audio ref={remoteAudioRef} autoPlay playsInline style={hiddenAudioStyle} />
              {remoteAudioPlaybackError && (
                <div role="status" style={{ position: "absolute", top: 72, left: "50%", transform: "translateX(-50%)", zIndex: 2, color: "#ffa502", fontSize: 12 }}>
                  Remote audio is waiting for playback permission. Click anywhere to retry.
                </div>
              )}
              <div className={`${styles.videoGrid} ${styles.videoGridDual}`}>
                <div className={styles.videoWrapper}>
                  <div className={styles.videoPlaceholder}>
                    <div className={styles.videoPlaceholderAvatar}>{isDoctor ? "👤" : "👨‍⚕️"}</div>
                    <div className={styles.videoPlaceholderName}>{isDoctor ? patientName : doctorName}</div>
                    <div className={styles.videoPlaceholderRole}>{isDoctor ? "Patient" : `Doctor - ${doctorSpecialty}`}</div>
                    <div className={styles.videoPlaceholderRole} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
                      {participantCount >= 2 ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 999, background: "rgba(46,213,115,0.15)", color: "#2ed573", fontSize: 12, fontWeight: 600 }}>
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#2ed573" }} /> Connected
                        </span>
                      ) : (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 999, background: "rgba(255,165,2,0.15)", color: "#ffa502", fontSize: 12, fontWeight: 600 }}>
                          ⏳ Waiting for the other participant to join...
                        </span>
                      )}
                    </div>
                  </div>
                  <div className={styles.participantBadge}>
                    <span>{remoteAudioOn ? "🔊" : "🔇"}</span>
                    <span>{isDoctor ? patientName : doctorName}</span>
                  </div>
                </div>
                <div className={styles.videoWrapper}>
                  <div className={styles.videoPlaceholder}>
                    <div className={styles.videoPlaceholderAvatar}>👤</div>
                    <div className={styles.videoPlaceholderName}>You</div>
                    <div className={styles.videoPlaceholderRole}>{isDoctor ? "Doctor" : "Patient"}</div>
                  </div>
                  <div className={styles.participantBadge}><span>{isAudioOn ? "🔊" : "🔇"}</span><span>You</span></div>
                  {!isAudioOn && <div className={styles.participantMicOff}>🔇</div>}
                  {isHandRaised && <div className={styles.raisedHandIndicator}>✋</div>}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* The one and only remote audio sink for the video layout: the
                  remote <video> below is muted, otherwise both elements play the
                  same audio and the voice is doubled/echoed. */}
              <audio ref={remoteAudioRef} autoPlay playsInline style={hiddenAudioStyle} />
              <div className={styles.meetingHeader}>
                <div className={styles.meetingInfo}>
                  <div className={styles.meetingTitle}>Telemedicine Consultation</div>
                  <div className={styles.meetingId}>ID: {meetingId}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <div style={{ fontSize: 12, color: participantCount >= 2 ? "#2ed573" : "#ffa502" }}>
                    {participantCount >= 2 ? "🟢 Connected" : "🟡 Waiting..."}
                  </div>
                  <div className={styles.meetingTimer}>⏱️ {formattedTime}</div>
                  <RecordingIndicator isRecording={isRecording} isUploading={isUploading} isSaved={isSaved} hasError={hasError} error={recordingError} />
                </div>
              </div>
              {remoteAudioPlaybackError && (
                <div role="status" style={{ position: "absolute", top: 72, left: "50%", transform: "translateX(-50%)", zIndex: 2, color: "#ffa502", fontSize: 12 }}>
                  Remote audio is waiting for playback permission. Click anywhere to retry.
                </div>
              )}
              <div className={`${styles.videoGrid} ${styles.videoGridDual}`}>
                <div className={styles.videoWrapper}>
                  {isWebRTCConnected && remoteStream && remoteVideoOn ? (
                    <video ref={remoteVideoRef} autoPlay playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <div className={styles.videoPlaceholder}>
                      <div className={styles.videoPlaceholderAvatar}>{isDoctor ? "👤" : "👨‍⚕️"}</div>
                      <div className={styles.videoPlaceholderName}>{isDoctor ? patientName : doctorName}</div>
                      <div className={styles.videoPlaceholderRole}>{isDoctor ? "Patient" : `Doctor - ${doctorSpecialty}`}</div>
                      {isWebRTCConnected && !remoteVideoOn && (
                        <div style={{ marginTop: 8, fontSize: 12, color: "#ffa502" }}>📷 Camera Off</div>
                      )}
                    </div>
                  )}
                  <div className={styles.participantBadge}>
                    <span>{remoteAudioOn ? "🔊" : "🔇"}</span>
                    <span>{isDoctor ? patientName : doctorName}</span>
                  </div>
                </div>
                <div className={styles.videoWrapper}>
                  {isVideoOn ? (
                    <video ref={localVideoRef} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <div className={styles.videoPlaceholder}>
                      <div className={styles.videoPlaceholderAvatar}>👤</div>
                      <div className={styles.videoPlaceholderName}>You</div>
                      <div className={styles.videoPlaceholderRole}>{isDoctor ? "Doctor" : "Patient"}</div>
                    </div>
                  )}
                  <div className={styles.participantBadge}><span>{isAudioOn ? "🔊" : "🔇"}</span><span>You</span></div>
                  {!isAudioOn && <div className={styles.participantMicOff}>🔇</div>}
                  {isHandRaised && <div className={styles.raisedHandIndicator}>✋</div>}
                </div>
              </div>
            </>
          )}

          {/* Persistent media notice: names the real cause (in-app browser, http
              link, denied permission, busy device) and offers a retry. It stays
              until media works or the user dismisses it - unlike the toast, which
              is why "no audio and video permission" could never be acted on. */}
          {mediaIssue && (
            <div className={styles.mediaBanner} role="alert">
              <div className={styles.mediaBannerBody}>
                <div className={styles.mediaBannerTitle}>{mediaIssue.title}</div>
                <div className={styles.mediaBannerDetail}>{mediaIssue.detail}</div>
              </div>
              <div className={styles.mediaBannerActions}>
                {mediaIssue.openInBrowser && mediaIssue.handoffHref && (
                  <a className={styles.mediaBannerButton} href={mediaIssue.handoffHref}>
                    Open in browser
                  </a>
                )}
                <button type="button" className={styles.mediaBannerButton} onClick={copyMeetingLink}>
                  Copy link
                </button>
                <button
                  type="button"
                  className={styles.mediaBannerButtonPrimary}
                  onClick={() => setMediaRetry((count) => count + 1)}
                >
                  Try again
                </button>
                <button
                  type="button"
                  className={styles.mediaBannerClose}
                  onClick={() => setMediaIssue(null)}
                  aria-label="Dismiss"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Camera toggle toast notification */}
          {cameraToast && (
            <div className={styles.cameraToast}>
              <span className={styles.cameraToastIcon}>{cameraToast.icon}</span>
              <span className={styles.cameraToastMessage}>{cameraToast.message}</span>
            </div>
          )}
          <div className={styles.controlsBar}>
            <button className={`${styles.controlButton} ${!isAudioOn ? styles.controlButtonOff : ""}`} onClick={toggleMic} title={isAudioOn ? "Mute" : localMediaReady ? "Unmute" : "Enable microphone"}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {isAudioOn ? (
                  <><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></>
                ) : (
                  <><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></>
                )}
              </svg>
              <span className={styles.controlLabel}>{isAudioOn ? "Mute" : localMediaReady ? "Unmute" : "Enable mic"}</span>
            </button>
            <button
              className={`${styles.controlButton} ${!isVideoOn ? styles.controlButtonOff : ""} ${isAudioOnly ? styles.controlButtonDisabled : ""}`}
              onClick={toggleCamera}
              disabled={isAudioOnly}
              title={isAudioOnly ? "Camera unavailable in audio consultation" : isVideoOn ? "Camera Off" : "Camera On"}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {isVideoOn ? (
                  <><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></>
                ) : (
                  <><line x1="1" y1="1" x2="23" y2="23"/><path d="M21 21H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3l3-3h6l3 3h3a2 2 0 0 1 2 2v9.34"/></>
                )}
              </svg>
              <span className={styles.controlLabel}>
                {isAudioOnly ? "No camera" : isVideoOn ? "Camera Off" : "Camera On"}
              </span>
            </button>
            <button className={`${styles.controlButton} ${isScreenSharing ? styles.controlButtonActive : ""}`} onClick={() => setIsScreenSharing((prev) => !prev)} title="Screen Share">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>
              </svg>
              <span className={styles.controlLabel}>Screen Share</span>
            </button>
            <button className={`${styles.controlButton} ${isHandRaised ? styles.controlButtonActive : ""}`} onClick={toggleHandRaise} title="Raise Hand">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 18v-6a2 2 0 0 1 4 0v2"/><path d="M11 14V6a2 2 0 0 1 4 0v8"/><path d="M15 12V4a2 2 0 0 1 4 0v10"/><path d="M19 10V3a2 2 0 0 0-2-2 2 2 0 0 0-2 2v3"/><path d="M7 18v-6"/><path d="M3 21l3-3 3 3"/>
              </svg>
              <span className={styles.controlLabel}>Raise Hand</span>
            </button>
            <button className={`${styles.controlButton} ${isSidePanelOpen && sidePanelTab === "chat" ? styles.controlButtonActive : ""}`} onClick={() => { setSidePanelTab("chat"); setIsSidePanelOpen(true); }} title="Chat">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
              <span className={styles.controlLabel}>Chat</span>
            </button>
            <button className={`${styles.controlButton} ${isSidePanelOpen && sidePanelTab === "files" ? styles.controlButtonActive : ""}`} onClick={() => { setSidePanelTab("files"); setIsSidePanelOpen(true); }} title="Files">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
              </svg>
              <span className={styles.controlLabel}>Files</span>
            </button>
            {isDoctor ? (
              <button
                className={`${styles.controlButton} ${isRecording ? styles.controlButtonActive : ""} ${isUploading ? styles.controlButtonDisabled : ""}`}
                onClick={() => (isRecording ? stopRecording() : startRecording())}
                disabled={isUploading}
                title={isUploading ? "Saving recording…" : isRecording ? "Stop Recording" : "Record"}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill={isRecording ? "#ff4757" : "none"}/>
                </svg>
                <span className={styles.controlLabel}>{isUploading ? "Saving…" : isRecording ? "Stop Rec" : "Record"}</span>
              </button>
            ) : null}
            <button className={`${styles.controlButton} ${styles.controlButtonEnd}`} onClick={endCall} title="End Call">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
              </svg>
              <span className={styles.controlLabel}>End Call</span>
            </button>
          </div>
        </div>

        <div className={`${styles.sidePanel} ${!isSidePanelOpen ? styles.sidePanelClosed : ""}`}>
          {isSidePanelOpen && (
            <SidePanel
              activeTab={sidePanelTab}
              onTabChange={setSidePanelTab}
              onClose={() => setIsSidePanelOpen(false)}
              consultation={consultation}
              messages={messages}
              onSendMessage={handleSendMessage}
              files={files}
              onFileUpload={handleFileUpload}
              onFileDownload={handleFileDownload}
              userType={userType}
              remoteTyping={remoteTyping}
            />
          )}
        </div>
      </div>
    </div>
  );
}
