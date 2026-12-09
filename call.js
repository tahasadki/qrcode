// ============================================================
// call.js — WebRTC Video Call with Real-Time Moroccan Darija Translation
//
// Role: tourist (creates room + offer, communicates with Moroccan host)
// ============================================================

import { app } from './firebase-config.js';
import { hangup } from './signaling.js';
import {
  translateText, createSpeechRecognizer, speakText
} from './translator.js';
import {
  getFirestore, doc, onSnapshot, updateDoc,
  serverTimestamp, runTransaction, arrayUnion
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

// ── Page type (tourist | owner) ─────────────────────────────────
const PAGE_TYPE = window.__PAGE_TYPE__ || 'tourist';
const db = getFirestore(app);

// ── URL & Language Settings ─────────────────────────────────────
const urlParams = new URLSearchParams(window.location.search);
let roomId = urlParams.get('room') || generateRoomId();
let touristLang = urlParams.get('lang') || 'en';
let callMode = urlParams.get('mode') || 'video';
const forcedRole = urlParams.get('role'); // optional: 'owner' from host-login.html
let myRole = forcedRole || PAGE_TYPE;

// ── DOM Elements ────────────────────────────────────────────────
const roomBadge = document.getElementById('roomBadge');
const roomIdDisplay = document.getElementById('roomIdDisplay');
const connStateDisplay = document.getElementById('connStateDisplay');
const touristLangSelect = document.getElementById('touristLangSelect');
const localLangBadge = document.getElementById('localLangBadge');

const remoteVideo = document.getElementById('remoteVideo');
const remoteWaiting = document.getElementById('remoteWaiting');
const remoteSubtitle = document.getElementById('remoteSubtitle');
const remoteSubText = document.getElementById('remoteSubText');

const localVideo = document.getElementById('localVideo');
const localWaiting = document.getElementById('localWaiting');
const localSubtitle = document.getElementById('localSubtitle');
const localSubText = document.getElementById('localSubText');

const statusRow = document.getElementById('statusRow');
const statusText = document.getElementById('statusText');
const callControls = document.getElementById('callControls');
const preCallControls = document.getElementById('preCallControls');

const muteBtn = document.getElementById('muteBtn');
const cameraBtn = document.getElementById('cameraBtn');
const transToggleBtn = document.getElementById('transToggleBtn');
const ttsToggleBtn = document.getElementById('ttsToggleBtn');
const endBtn = document.getElementById('endBtn');
const retryBtn = document.getElementById('retryBtn');
const copyLinkBtn = document.getElementById('copyLinkBtn');

const chatInput = document.getElementById('chatInput');
const sendChatBtn = document.getElementById('sendChatBtn');

const hostTransText = document.getElementById('hostTransText');
const hostOrigText = document.getElementById('hostOrigText');
const hostMsgTime = document.getElementById('hostMsgTime');

const touristTransText = document.getElementById('touristTransText');
const touristOrigText = document.getElementById('touristOrigText');
const touristMsgTime = document.getElementById('touristMsgTime');

// ── WebRTC & State ──────────────────────────────────────────────
let pc = null;
let dataChannel = null;
let localStream = null;
let remoteStream = null;
let unsubRoom = null;

let muted = false;
let cameraOff = false;
let translationEnabled = true;
let ttsEnabled = true;

let remoteDescriptionSet = false;
let candidateQueue = [];
let processedCandidates = new Set();
let processedMessages = new Set();
let hasSentOffer = false;
let hasSentAnswer = false;
let isHandlingAnswer = false;
let stuckTimer = null;
let speechRecognizer = null;

const State = {
  WAITING: 'waiting',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  FAILED: 'failed',
  ENDED: 'ended'
};
let callState = State.WAITING;

// Teardown context proxy
const ctx = {
  hungUp: false,
  db,
  get pc() { return pc; },
  set pc(v) { pc = v; },
  get localStream() { return localStream; },
  set localStream(v) { localStream = v; },
  get remoteStream() { return remoteStream; },
  set remoteStream(v) { remoteStream = v; },
  get unsubRoom() { return unsubRoom; },
  set unsubRoom(v) { unsubRoom = v; },
  get roomId() { return roomId; },
  set roomId(v) { roomId = v; },
  localVideo,
  remoteVideo,
  statusText,
  onEnded(reason) { endTouristUI(reason); }
};

function log(...args) {
  console.log('[call]', ...args);
}

function generateRoomId() {
  return 'call-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9);
}

function getMeta(name) {
  const el = document.querySelector(`meta[name="${name}"]`);
  const val = el ? el.getAttribute('content') : null;
  return val && val.trim() ? val.trim() : null;
}

// ── TURN credentials ────────────────────────────────────────────
let turnCredentials = null;

async function fetchTurnCredentials() {
  try {
    const res = await fetch('/api/turn', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      const servers = data.iceServers || [];
      const turnServer = servers.find(s => s.urls && s.urls.toString().startsWith('turn'));
      if (turnServer) {
        turnCredentials = {
          url: turnServer.urls,
          username: turnServer.username,
          credential: turnServer.credential
        };
        log('[call] TURN credentials fetched from /api/turn');
        return;
      }
    }
  } catch (_) {}

  const turnUrl = getMeta('turn-url') || window.__TURN_URL__;
  const turnUser = getMeta('turn-username') || window.__TURN_USERNAME__;
  const turnCred = getMeta('turn-credential') || window.__TURN_CREDENTIAL__;

  if (turnUrl && turnUser && turnCred) {
    turnCredentials = { url: turnUrl, username: turnUser, credential: turnCred };
    log('[call] TURN credentials loaded from meta/globals');
  }
}

function buildIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];

  if (turnCredentials) {
    servers.push({
      urls: turnCredentials.url,
      username: turnCredentials.username,
      credential: turnCredentials.credential
    });
  }
  return servers;
}

// ── Init ────────────────────────────────────────────────────────
async function init() {
  if (!urlParams.get('room')) {
    window.history.replaceState({}, '', `${window.location.pathname}?room=${roomId}&lang=${touristLang}&mode=${callMode}`);
  }

  if (touristLangSelect) {
    touristLangSelect.value = touristLang;
    touristLangSelect.addEventListener('change', (e) => {
      touristLang = e.target.value;
      if (localLangBadge) localLangBadge.textContent = touristLangSelect.options[touristLangSelect.selectedIndex].text;
      if (speechRecognizer) speechRecognizer.setLang(touristLang);
      const roomRef = doc(db, 'rooms', roomId);
      updateDoc(roomRef, { touristLang, updatedAt: serverTimestamp() }).catch(() => {});
      showToast(`تم تغيير اللغة إلى: ${touristLang}`);
    });
  }

  if (localLangBadge && touristLangSelect) {
    localLangBadge.textContent = touristLangSelect.options[touristLangSelect.selectedIndex].text;
  }

  roomBadge.textContent = `الغرفة: ${roomId}`;
  roomIdDisplay.textContent = roomId;

  await setupLocalStream();
  await fetchTurnCredentials();
  await joinRoom();
  startRoomListener();

  stuckTimer = setTimeout(() => {
    if (callState === State.WAITING) {
      updateStatus('waiting', '⏳ في انتظار المضيف (صاحب الرياض)…');
    }
  }, 45000);

  muteBtn?.addEventListener('click', toggleMute);
  cameraBtn?.addEventListener('click', toggleCamera);
  transToggleBtn?.addEventListener('click', toggleTranslation);
  ttsToggleBtn?.addEventListener('click', toggleTts);
  endBtn?.addEventListener('click', () => hangup('user-ended', ctx));
  copyLinkBtn?.addEventListener('click', copyRoomLink);
  retryBtn?.addEventListener('click', retryCall);

  sendChatBtn?.addEventListener('click', sendChatMessage);
  chatInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendChatMessage();
  });

  window.addEventListener('pagehide', () => hangup('page-closed', ctx));
}

// ── Local Media ─────────────────────────────────────────────────
async function setupLocalStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    console.warn('[call] mediaDevices unavailable (requires HTTPS on non-localhost)');
    localWaiting.innerHTML = '<div class="icon">💬</div><span>الكاميرا/الميكروفون يتطلبان HTTPS — يمكنك التواصل عبر المحادثة النصية</span>';
    return;
  }

  const constraints = {
    audio: true,
    video: callMode === 'video'
  };

  try {
    localStream = await navigator.mediaDevices.getUserMedia(constraints);
    localVideo.srcObject = localStream;
    localVideo.style.display = callMode === 'video' ? 'block' : 'none';
    if (callMode !== 'video') {
      localWaiting.innerHTML = '<div class="icon">🎙️</div><span>مكالمة صوتية — الميكروفون مفعّل</span>';
      localWaiting.style.display = 'flex';
    } else {
      localWaiting.style.display = 'none';
    }
    log('[call] Local media acquired');
  } catch (err) {
    console.warn('[call] Media error, trying audio only:', err.message);
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localVideo.style.display = 'none';
      localWaiting.innerHTML = '<div class="icon">🎙️</div><span>الميكروفون مفعّل (الصوت فقط)</span>';
    } catch (audioErr) {
      console.warn('[call] No camera/mic:', audioErr.message);
      localWaiting.innerHTML = '<div class="icon">💬</div><span>يمكنك التواصل عبر المحادثة النصية</span>';
    }
  }
}

// ── Join Room in Firestore ──────────────────────────────────────
async function joinRoom() {
  const roomRef = doc(db, 'rooms', roomId);
  const savedRoleKey = `riad_role_${roomId}`;
  let previouslyTourist = false;
  try {
    previouslyTourist = sessionStorage.getItem(savedRoleKey) === 'tourist';
  } catch (_) {}

  try {
    await runTransaction(db, async (transaction) => {
      const roomSnap = await transaction.get(roomRef);

      if (!roomSnap.exists()) {
        myRole = forcedRole === 'owner' ? 'owner' : 'tourist';
        transaction.set(roomRef, {
          status: 'waiting',
          hostJoined: myRole === 'tourist',
          guestJoined: myRole === 'owner',
          touristLang: touristLang,
          callMode: callMode,
          offer: null,
          answer: null,
          touristCandidates: [],
          ownerCandidates: [],
          messages: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        log('[call] Created room as', myRole.toUpperCase(), 'for roomId:', roomId);
      } else {
        const data = roomSnap.data();
        log('[call] room exists! data:', JSON.stringify(data));

        if (forcedRole === 'owner') {
          myRole = 'owner';
          transaction.update(roomRef, {
            guestJoined: true,
            status: data.status === 'ended' ? 'waiting' : (data.status || 'connecting'),
            updatedAt: serverTimestamp()
          });
          log('[call] Joined room as forced OWNER');
        } else if (data.status === 'ended' || (!data.hostJoined && !data.guestJoined) || previouslyTourist) {
          // Reclaim as tourist (e.g., room ended or tourist refreshed same tab)
          myRole = 'tourist';
          transaction.update(roomRef, {
            status: 'waiting',
            hostJoined: true,
            guestJoined: false,
            touristLang: touristLang,
            callMode: callMode,
            offer: null,
            answer: null,
            touristCandidates: [],
            ownerCandidates: [],
            messages: [],
            updatedAt: serverTimestamp()
          });
          log('[call] Reclaimed room as TOURIST');
        } else if (data.hostJoined && !data.guestJoined) {
          myRole = 'owner';
          transaction.update(roomRef, {
            guestJoined: true,
            updatedAt: serverTimestamp()
          });
          log('[call] Joined room as OWNER');
        } else if (!data.hostJoined && data.guestJoined) {
          myRole = 'tourist';
          transaction.update(roomRef, {
            hostJoined: true,
            updatedAt: serverTimestamp()
          });
          log('[call] Joined room as TOURIST (owner was waiting)');
        } else {
          myRole = 'owner';
          log('[call] Room active, joined as OWNER');
        }
      }
    });

    try {
      sessionStorage.setItem(savedRoleKey, myRole);
    } catch (_) {}
  } catch (err) {
    console.error('[call] Join room error:', err);
    showToast('تعذر الاتصال بقاعدة البيانات: ' + err.message);
  }
}

// ── Peer Connection ─────────────────────────────────────────────
function createPeerConnection() {
  if (pc) {
    pc.close();
    pc = null;
  }

  remoteDescriptionSet = false;
  candidateQueue = [];

  const iceServers = buildIceServers();
  pc = new RTCPeerConnection({ iceServers });

  if (myRole === 'tourist') {
    try {
      dataChannel = pc.createDataChannel('live-trans');
      setupDataChannel(dataChannel);
    } catch (_) {}
  } else {
    pc.ondatachannel = (event) => {
      dataChannel = event.channel;
      setupDataChannel(dataChannel);
    };
  }

  let hasAudioTrack = false;
  let hasVideoTrack = false;

  if (localStream) {
    localStream.getTracks().forEach(track => {
      if (track.kind === 'audio') hasAudioTrack = true;
      if (track.kind === 'video') hasVideoTrack = true;
      pc.addTrack(track, localStream);
    });
  }

  // Ensure offerer always negotiates audio/video reception even if local camera/mic is unavailable
  if (myRole === 'tourist') {
    if (!hasAudioTrack) {
      try { pc.addTransceiver('audio', { direction: 'recvonly' }); } catch (_) {}
    }
    if (!hasVideoTrack) {
      try { pc.addTransceiver('video', { direction: 'recvonly' }); } catch (_) {}
    }
  }

  pc.ontrack = (event) => {
    if (event.streams && event.streams[0]) {
      remoteStream = event.streams[0];
      remoteVideo.srcObject = remoteStream;
      remoteVideo.style.display = 'block';
      remoteWaiting.style.display = 'none';
      log('[call] Remote track received');
    }
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      sendIceCandidate(event.candidate);
    }
  };

  pc.oniceconnectionstatechange = () => {
    const state = pc.iceConnectionState;
    log('[call] ICE state:', state);
    connStateDisplay.textContent = state;

    if (state === 'checking') {
      setCallState(State.CONNECTING);
    } else if (state === 'connected' || state === 'completed') {
      setCallState(State.CONNECTED);
    } else if (state === 'disconnected') {
      updateStatus('connecting', '🔄 إعادة الاتصال…');
    } else if (state === 'failed') {
      setCallState(State.FAILED);
    }
  };

  return pc;
}

function setupDataChannel(dc) {
  dc.onopen = () => log('[call] DataChannel opened (live subtitles ready)');
  dc.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data);
      const msgKey = `${msg.sender}_${msg.timestamp}_${msg.original}`;
      if (processedMessages.has(msgKey)) return;
      processedMessages.add(msgKey);
      handleIncomingSubtitle(msg);
    } catch (_) {}
  };
}

// ── Offer / Answer ──────────────────────────────────────────────
async function createAndSendOffer() {
  if (hasSentOffer) return;
  hasSentOffer = true;

  log('[call] Creating offer...');
  setCallState(State.WAITING);
  createPeerConnection();

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  const offerPayload = { type: offer.type, sdp: offer.sdp };
  const roomRef = doc(db, 'rooms', roomId);
  await updateDoc(roomRef, {
    offer: offerPayload,
    answer: null,
    status: 'connecting',
    updatedAt: serverTimestamp()
  });

  updateStatus('connecting', 'جاري إنشاء الاتصال…');
  log('[call] Offer sent to Firestore');
}

async function handleOffer(offer) {
  if (hasSentAnswer) return;
  hasSentAnswer = true;

  log('[call] Handling offer...');
  setCallState(State.CONNECTING);
  createPeerConnection();

  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  remoteDescriptionSet = true;
  flushCandidateQueue();

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  const answerPayload = { type: answer.type, sdp: answer.sdp };
  const roomRef = doc(db, 'rooms', roomId);
  await updateDoc(roomRef, {
    answer: answerPayload,
    status: 'connected',
    updatedAt: serverTimestamp()
  });
  log('[call] Answer sent to Firestore');
}

async function handleAnswer(answer) {
  if (isHandlingAnswer || remoteDescriptionSet || !pc || pc.signalingState !== 'have-local-offer') return;
  isHandlingAnswer = true;

  log('[call] Handling answer...');
  setCallState(State.CONNECTING);
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(answer));
    remoteDescriptionSet = true;
    flushCandidateQueue();
  } finally {
    isHandlingAnswer = false;
  }
}

// ── ICE Exchange via Document Arrays ────────────────────────────
async function sendIceCandidate(candidate) {
  const roomRef = doc(db, 'rooms', roomId);
  const field = myRole === 'tourist' ? 'touristCandidates' : 'ownerCandidates';
  const candPayload = candidate.toJSON ? candidate.toJSON() : {
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex
  };
  try {
    await updateDoc(roomRef, {
      [field]: arrayUnion(candPayload)
    });
  } catch (err) {
    console.warn('[call] sendIceCandidate error:', err.message);
  }
}

function ingestRemoteCandidates(candidatesArray) {
  if (!Array.isArray(candidatesArray)) return;

  for (const candData of candidatesArray) {
    const key = JSON.stringify(candData);
    if (processedCandidates.has(key)) continue;
    processedCandidates.add(key);

    const candidate = new RTCIceCandidate(candData);
    if (remoteDescriptionSet && pc) {
      pc.addIceCandidate(candidate).catch(() => {});
    } else {
      candidateQueue.push(candidate);
    }
  }
}

function flushCandidateQueue() {
  if (!pc || candidateQueue.length === 0) return;
  for (const c of candidateQueue) {
    pc.addIceCandidate(c).catch(() => {});
  }
  candidateQueue = [];
}

// ── Unified Single Room Listener ────────────────────────────────
function startRoomListener() {
  if (unsubRoom) {
    unsubRoom();
    unsubRoom = null;
  }

  const roomRef = doc(db, 'rooms', roomId);

  unsubRoom = onSnapshot(roomRef, async (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();

    if (data.status === 'ended') {
      hangup('remote-ended', ctx);
      return;
    }

    // Ingest ICE candidates from peer
    const peerCandidates = myRole === 'tourist' ? data.ownerCandidates : data.touristCandidates;
    ingestRemoteCandidates(peerCandidates);

    // Ingest messages
    if (Array.isArray(data.messages)) {
      for (const msg of data.messages) {
        const msgKey = `${msg.sender}_${msg.timestamp}_${msg.original}`;
        if (!processedMessages.has(msgKey)) {
          processedMessages.add(msgKey);
          handleIncomingSubtitle(msg);
        }
      }
    }

    // Tourist: Owner joined -> create offer
    if (myRole === 'tourist' && data.guestJoined && !data.offer && !hasSentOffer) {
      try {
        await createAndSendOffer();
      } catch (err) {
        console.error('[call] createAndSendOffer error:', err);
        showToast('حدث خطأ في الاتصال: ' + err.message);
      }
      return;
    }

    // Start speech recognition as soon as room connects in signaling too (fallback if ICE is slow)
    if (data.status === 'connected' && !speechRecognizer && translationEnabled) {
      startTouristSpeechRecognition();
    }

    try {
      // Tourist: Owner answer arrived
      if (myRole === 'tourist' && data.answer && !remoteDescriptionSet && pc && pc.signalingState === 'have-local-offer') {
        await handleAnswer(data.answer);
        return;
      }

      // Owner: Tourist offer arrived
      if (myRole === 'owner' && data.offer && !data.answer && !hasSentAnswer && !remoteDescriptionSet) {
        await handleOffer(data.offer);
        return;
      }
    } catch (err) {
      console.error('[call] Signaling transition error:', err);
      showToast('حدث خطأ في الاتصال: ' + err.message);
    }
  }, (err) => {
    console.warn('[call] Room listener error:', err.message);
  });
}

// ── Translation & Subtitles Handling ────────────────────────────
async function handleIncomingSubtitle(msg) {
  if (!msg) return;

  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // 1. Message from Moroccan Host -> Display for Tourist
  if (msg.sender === 'owner') {
    let displayText = msg.translated || msg.original;

    if (!msg.translated || msg.targetLang !== touristLang) {
      displayText = await translateText(msg.original, 'ar-MA', touristLang);
    }

    remoteSubText.textContent = displayText;
    remoteSubtitle.classList.add('visible');
    setTimeout(() => remoteSubtitle.classList.remove('visible'), 7000);

    hostTransText.textContent = displayText;
    hostOrigText.textContent = `الأصل بالدارجة: "${msg.original}"`;
    if (hostMsgTime) hostMsgTime.textContent = timeStr;

    if (ttsEnabled && displayText) {
      speakText(displayText, touristLang);
    }
  }

  // 2. Message from Tourist -> Confirmation
  if (msg.sender === 'tourist' && msg.original) {
    touristTransText.textContent = msg.translated || '—';
    touristOrigText.textContent = `أنت: "${msg.original}"`;
    if (touristMsgTime) touristMsgTime.textContent = timeStr;
  }
}

// ── Speech Recognition ──────────────────────────────────────────
function startTouristSpeechRecognition() {
  if (speechRecognizer) speechRecognizer.stop();

  speechRecognizer = createSpeechRecognizer({
    lang: touristLang,
    onInterim: (interim) => {
      localSubText.textContent = interim;
      localSubtitle.classList.add('visible');
    },
    onFinal: async (finalText) => {
      localSubText.textContent = finalText;
      localSubtitle.classList.add('visible');
      setTimeout(() => localSubtitle.classList.remove('visible'), 5000);

      if (!translationEnabled) return;

      const translated = await translateText(finalText, touristLang, 'ar-MA');

      const payload = {
        sender: 'tourist',
        original: finalText,
        translated: translated,
        lang: touristLang,
        targetLang: 'ar-MA',
        timestamp: Date.now()
      };

      const msgKey = `${payload.sender}_${payload.timestamp}_${payload.original}`;
      processedMessages.add(msgKey);

      if (dataChannel && dataChannel.readyState === 'open') {
        dataChannel.send(JSON.stringify(payload));
      }

      try {
        const roomRef = doc(db, 'rooms', roomId);
        await updateDoc(roomRef, {
          messages: arrayUnion(payload)
        });
      } catch (_) {}

      handleIncomingSubtitle(payload);
    },
    onError: (err) => console.warn('[call] Speech error:', err)
  });

  if (speechRecognizer) {
    speechRecognizer.start();
  }
}

// ── Instant Chat Input ──────────────────────────────────────────
async function sendChatMessage() {
  const text = chatInput?.value?.trim();
  if (!text) return;
  chatInput.value = '';

  localSubText.textContent = text;
  localSubtitle.classList.add('visible');
  setTimeout(() => localSubtitle.classList.remove('visible'), 5000);

  const translated = await translateText(text, touristLang, 'ar-MA');

  const payload = {
    sender: 'tourist',
    original: text,
    translated: translated,
    lang: touristLang,
    targetLang: 'ar-MA',
    timestamp: Date.now()
  };

  const msgKey = `${payload.sender}_${payload.timestamp}_${payload.original}`;
  processedMessages.add(msgKey);

  if (dataChannel && dataChannel.readyState === 'open') {
    dataChannel.send(JSON.stringify(payload));
  }

  try {
    const roomRef = doc(db, 'rooms', roomId);
    await updateDoc(roomRef, {
      messages: arrayUnion(payload)
    });
  } catch (_) {}

  handleIncomingSubtitle(payload);
  showToast('تم إرسال وترجمة رسالتك للمضيف');
}

// ── State Machine & UI ──────────────────────────────────────────
function setCallState(newState) {
  log('[call] State:', callState, '→', newState);
  callState = newState;

  switch (newState) {
    case State.WAITING:
      updateStatus('waiting', 'في انتظار انضمام المضيف…');
      callControls.style.display = 'none';
      preCallControls.style.display = 'flex';
      hideRetryButton();
      break;

    case State.CONNECTING:
      updateStatus('connecting', 'جاري الاتصال والترجمة…');
      hideRetryButton();
      break;

    case State.CONNECTED:
      if (stuckTimer) { clearTimeout(stuckTimer); stuckTimer = null; }
      updateStatus('connected', '🟢 متصل — الترجمة الفورية بالدارجة المغربية مفعّلة');
      callControls.style.display = 'flex';
      preCallControls.style.display = 'none';
      hideRetryButton();
      if (!speechRecognizer) startTouristSpeechRecognition();
      break;

    case State.FAILED:
      if (stuckTimer) { clearTimeout(stuckTimer); stuckTimer = null; }
      updateStatus('failed', '⚠️ تعذر ربط الفيديو عبر الشبكة — يمكنك التواصل عبر المحادثة والترجمة أدناه أو إعادة المحاولة');
      callControls.style.display = 'flex';
      if (!speechRecognizer) startTouristSpeechRecognition();
      showRetryButton();
      break;

    case State.ENDED:
      if (stuckTimer) { clearTimeout(stuckTimer); stuckTimer = null; }
      updateStatus('ended', 'انتهت المكالمة');
      callControls.style.display = 'none';
      preCallControls.style.display = 'flex';
      if (speechRecognizer) {
        speechRecognizer.stop();
        speechRecognizer = null;
      }
      hideRetryButton();
      break;
  }
}

function updateStatus(state, text) {
  if (statusRow) statusRow.className = 'status-row ' + state;
  if (statusText) statusText.textContent = text;
}

function showRetryButton() {
  if (retryBtn) retryBtn.style.display = 'inline-flex';
}

function hideRetryButton() {
  if (retryBtn) retryBtn.style.display = 'none';
}

async function retryCall() {
  if (pc) { pc.close(); pc = null; }
  ctx.hungUp = false;
  hasSentOffer = false;
  hasSentAnswer = false;
  isHandlingAnswer = false;
  remoteDescriptionSet = false;
  candidateQueue = [];
  processedCandidates.clear();
  processedMessages.clear();

  const roomRef = doc(db, 'rooms', roomId);
  await updateDoc(roomRef, {
    offer: null,
    answer: null,
    status: 'waiting',
    touristCandidates: [],
    ownerCandidates: [],
    updatedAt: serverTimestamp()
  });

  startRoomListener();
  if (myRole === 'tourist') {
    setCallState(State.WAITING);
  }
}

function toggleMute() {
  if (!localStream) return;
  muted = !muted;
  localStream.getAudioTracks().forEach(t => t.enabled = !muted);
  muteBtn.textContent = muted ? '🔇 رفع الكتم' : '🎤 كتم الصوت';
  muteBtn.classList.toggle('active', muted);
}

function toggleCamera() {
  if (!localStream) return;
  cameraOff = !cameraOff;
  localStream.getVideoTracks().forEach(t => t.enabled = !cameraOff);
  cameraBtn.textContent = cameraOff ? '📷 تشغيل الكاميرا' : '📷 إيقاف الكاميرا';
  cameraBtn.classList.toggle('active', cameraOff);
  localVideo.style.display = cameraOff ? 'none' : 'block';
  localWaiting.style.display = cameraOff ? 'block' : 'none';
}

function toggleTranslation() {
  translationEnabled = !translationEnabled;
  transToggleBtn.textContent = translationEnabled ? '🌐 الترجمة: مفعّلة' : '🌐 الترجمة: معطّلة';
  transToggleBtn.classList.toggle('off', !translationEnabled);
}

function toggleTts() {
  ttsEnabled = !ttsEnabled;
  ttsToggleBtn.textContent = ttsEnabled ? '🔊 الصوت: مفعّل' : '🔇 الصوت: صامت';
  ttsToggleBtn.classList.toggle('off', !ttsEnabled);
}

function copyRoomLink() {
  navigator.clipboard.writeText(window.location.href).then(() => {
    showToast('تم نسخ رابط الغرفة');
  }).catch(() => {
    showToast('فشل النسخ');
  });
}

function endTouristUI(reason) {
  setCallState(State.ENDED);
  showToast('انتهت المكالمة');
}

function showToast(msg) {
  const existing = document.querySelector('.error-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'error-toast';
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// ── Launch ──────────────────────────────────────────────────────
init();
