// ============================================================
// owner.js — Host Dashboard & Real-Time Moroccan Darija Call Hub
// ============================================================

import { app } from './firebase-config.js';
import { hangup } from './signaling.js';
import {
  translateText, createSpeechRecognizer, speakText
} from './translator.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {
  getFirestore, doc, onSnapshot, updateDoc, collection, query, where, serverTimestamp, arrayUnion
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { OWNER_UID } from './owner-config.js';

let db = getFirestore(app);
let auth = null;
let currentRoomId = null;
let currentTouristLang = 'en';

let unsubRooms = null;
let unsubRoom = null;
let turnCredentials = null;

// ── DOM elements ────────────────────────────────────────────────
const loginForm = document.getElementById('loginForm');
const loginEmail = document.getElementById('loginEmail');
const loginPassword = document.getElementById('loginPassword');
const loginBtn = document.getElementById('loginBtn');
const demoLoginBtn = document.getElementById('demoLoginBtn');
const loginError = document.getElementById('loginError');
const authSection = document.getElementById('authSection');
const dashboardSection = document.getElementById('dashboardSection');
const roomsList = document.getElementById('roomsList');
const noCallsMsg = document.getElementById('noCallsMsg');
const toggleChimeBtn = document.getElementById('toggleChimeBtn');
const ownerUserDisplay = document.getElementById('ownerUserDisplay');

const ownerVideoPanel = document.getElementById('ownerVideoPanel');
const ownerStatus = document.getElementById('ownerStatus');
const ownerStatusText = document.getElementById('ownerStatusText');
const ownerLocalVideo = document.getElementById('ownerLocalVideo');
const ownerLocalWaiting = document.getElementById('ownerLocalWaiting');
const ownerLocalSubtitle = document.getElementById('ownerLocalSubtitle');
const ownerLocalSubText = document.getElementById('ownerLocalSubText');

const ownerRemoteVideo = document.getElementById('ownerRemoteVideo');
const ownerRemoteWaiting = document.getElementById('ownerRemoteWaiting');
const ownerRemoteSubtitle = document.getElementById('ownerRemoteSubtitle');
const ownerRemoteSubText = document.getElementById('ownerRemoteSubText');
const ownerTouristLangBadge = document.getElementById('ownerTouristLangBadge');

const ownerMuteBtn = document.getElementById('ownerMuteBtn');
const ownerCameraBtn = document.getElementById('ownerCameraBtn');
const ownerTransBtn = document.getElementById('ownerTransBtn');
const ownerTtsBtn = document.getElementById('ownerTtsBtn');
const ownerEndBtn = document.getElementById('ownerEndBtn');

const ownerChatInput = document.getElementById('ownerChatInput');
const ownerSendChatBtn = document.getElementById('ownerSendChatBtn');
const ownerHostTranscript = document.getElementById('ownerHostTranscript');
const ownerTouristTranscript = document.getElementById('ownerTouristTranscript');

// ── WebRTC & Audio State ────────────────────────────────────────
let ownerPc = null;
let ownerDataChannel = null;
let ownerLocalStream = null;
let ownerRemoteStream = null;
let ownerRemoteDescriptionSet = false;
let ownerCandidateQueue = [];
let processedCandidates = new Set();
let processedMessages = new Set();
let ownerHasSentAnswer = false;
let callCtx = null;

let muted = false;
let cameraOff = false;
let translationEnabled = true;
let ttsEnabled = true;
let chimeEnabled = true;
let speechRecognizer = null;
let knownRoomIds = new Set();
let isDemoMode = false;
let isAcceptingCall = false;
let staleRoomIds = [];
const clearStaleBtn = document.getElementById('clearStaleBtn');

// ── TURN credentials ────────────────────────────────────────────
function getMeta(name) {
  const el = document.querySelector(`meta[name="${name}"]`);
  const val = el ? el.getAttribute('content') : null;
  return val && val.trim() ? val.trim() : null;
}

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
        console.log('[owner] TURN credentials fetched from /api/turn');
        return;
      }
    }
  } catch (_) {}

  const turnUrl = getMeta('turn-url') || window.__TURN_URL__;
  const turnUser = getMeta('turn-username') || window.__TURN_USERNAME__;
  const turnCred = getMeta('turn-credential') || window.__TURN_CREDENTIAL__;

  if (turnUrl && turnUser && turnCred) {
    turnCredentials = { url: turnUrl, username: turnUser, credential: turnCred };
    console.log('[owner] TURN credentials loaded from meta/globals');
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

// ── Sound Synthesizer (Audio Chime) ─────────────────────────────
function playIncomingChime() {
  if (!chimeEnabled) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    const now = ctx.currentTime;
    [
      { freq: 698.46, time: 0 },
      { freq: 880.00, time: 0.18 },
      { freq: 1046.50, time: 0.36 }
    ].forEach(note => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.time);
      gain.gain.setValueAtTime(0.3, now + note.time);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.time + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.time);
      osc.stop(now + note.time + 0.6);
    });
  } catch (_) {}
}

// ── Init ────────────────────────────────────────────────────────
async function initOwner() {
  try {
    auth = getAuth(app);
    db = getFirestore(app);

    fetchTurnCredentials();

    onAuthStateChanged(auth, (user) => {
      if (user) {
        handleAuthState(user);
      } else if (!isDemoMode) {
        showAuthSection();
      }
    });

    loginForm?.addEventListener('submit', handleLogin);
    loginBtn?.addEventListener('click', handleLogin);
    demoLoginBtn?.addEventListener('click', () => {
      isDemoMode = true;
      showDashboard();
      if (ownerUserDisplay) ownerUserDisplay.textContent = 'وضع المعاينة السريعة (Demo)';
      startWaitingRoomsListener();
    });

    clearStaleBtn?.addEventListener('click', clearStaleRooms);

    toggleChimeBtn?.addEventListener('click', () => {
      chimeEnabled = !chimeEnabled;
      toggleChimeBtn.textContent = chimeEnabled ? '🔔 نغمة الاتصال: مفعّلة' : '🔕 نغمة الاتصال: صامتة';
      if (chimeEnabled) playIncomingChime();
    });

    // Teardown context for signaling.js
    callCtx = {
      hungUp: false,
      db,
      get pc() { return ownerPc; },
      set pc(v) { ownerPc = v; },
      get localStream() { return ownerLocalStream; },
      set localStream(v) { ownerLocalStream = v; },
      get remoteStream() { return ownerRemoteStream; },
      set remoteStream(v) { ownerRemoteStream = v; },
      get unsubRoom() { return unsubRoom; },
      set unsubRoom(v) { unsubRoom = v; },
      get roomId() { return currentRoomId; },
      set roomId(v) { currentRoomId = v; },
      localVideo: ownerLocalVideo,
      remoteVideo: ownerRemoteVideo,
      statusText: ownerStatusText,
      onEnded(reason) { endOwnerUI(reason); }
    };

    if (ownerEndBtn) ownerEndBtn.addEventListener('click', () => hangup('user-ended', callCtx));
    if (ownerMuteBtn) ownerMuteBtn.addEventListener('click', toggleMute);
    if (ownerCameraBtn) ownerCameraBtn.addEventListener('click', toggleCamera);
    if (ownerTransBtn) ownerTransBtn.addEventListener('click', toggleTrans);
    if (ownerTtsBtn) ownerTtsBtn.addEventListener('click', toggleTts);

    if (ownerSendChatBtn) ownerSendChatBtn.addEventListener('click', sendHostMessage);
    if (ownerChatInput) ownerChatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendHostMessage();
    });

    // Quick Hospitality Chips
    document.querySelectorAll('.chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const phrase = btn.dataset.phrase;
        if (phrase) sendPhraseDirectly(phrase);
      });
    });

    // Accept / Reject call delegation
    roomsList?.addEventListener('click', (e) => {
      const acceptBtn = e.target.closest('.accept-btn');
      if (acceptBtn) {
        acceptCall(acceptBtn.dataset.room, acceptBtn.dataset.lang, acceptBtn.dataset.mode);
        return;
      }
      const dismissBtn = e.target.closest('.dismiss-btn');
      if (dismissBtn) {
        dismissRoom(dismissBtn.dataset.room);
      }
    });

  } catch (err) {
    console.error('[owner] Init error:', err);
    if (loginError) loginError.textContent = 'فشل في تهيئة النظام';
  }
}

function handleAuthState(user) {
  if (!user) return;

  if (OWNER_UID && OWNER_UID !== 'REPLACE_WITH_OWNER_UID' && user.uid !== OWNER_UID) {
    signOut(auth).then(() => {
      showAuthSection();
      if (loginError) loginError.textContent = 'غير مسموح بهذا الحساب';
    });
    return;
  }

  if (ownerUserDisplay) ownerUserDisplay.textContent = user.email || 'المضيف';
  showDashboard();
  startWaitingRoomsListener();
}

function showAuthSection() {
  authSection.style.display = 'block';
  dashboardSection.style.display = 'none';
  ownerVideoPanel.style.display = 'none';
  if (loginError) loginError.textContent = '';
}

function showDashboard() {
  authSection.style.display = 'none';
  dashboardSection.style.display = 'block';
  ownerVideoPanel.style.display = 'none';
  roomsList.innerHTML = '';
  noCallsMsg.style.display = 'block';
}

async function handleLogin(e) {
  e.preventDefault();
  const email = loginEmail.value.trim();
  const password = loginPassword.value.trim();
  loginError.textContent = '';

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    console.warn('[owner] Login failed:', err.message);
    loginError.textContent = 'تعذر الدخول. يمكنك استخدام زر (دخول سريع للمعاينة) للتجربة فوراً.';
  }
}

// ── Waiting Rooms Listener ──────────────────────────────────────
const STALE_ROOM_MS = 60 * 60 * 1000; // 60 minutes

function startWaitingRoomsListener() {
  if (unsubRooms) {
    unsubRooms();
    unsubRooms = null;
  }

  const roomsRef = collection(db, 'rooms');
  const q = query(roomsRef, where('status', '==', 'waiting'));
  let isInitialSnapshot = true;

  unsubRooms = onSnapshot(q, (snapshot) => {
    roomsList.innerHTML = '';
    staleRoomIds = [];

    const now = Date.now();
    const activeDocs = [];

    snapshot.docs.forEach((docSnap) => {
      const data = docSnap.data();
      const createdMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : now;
      if (now - createdMs <= STALE_ROOM_MS) {
        activeDocs.push(docSnap);
      } else {
        staleRoomIds.push(docSnap.id);
      }
    });

    if (clearStaleBtn) {
      clearStaleBtn.style.display = staleRoomIds.length > 0 ? 'inline-block' : 'none';
      clearStaleBtn.textContent = `🧹 إغلاق المكالمات القديمة (${staleRoomIds.length})`;
    }

    if (activeDocs.length === 0) {
      noCallsMsg.style.display = 'block';
      isInitialSnapshot = false;
      return;
    }

    noCallsMsg.style.display = 'none';

    // Sort newest first so live incoming calls always appear at the top
    const sortedDocs = activeDocs.sort((a, b) => {
      const aMs = a.data().createdAt?.toMillis ? a.data().createdAt.toMillis() : now;
      const bMs = b.data().createdAt?.toMillis ? b.data().createdAt.toMillis() : now;
      return bMs - aMs;
    });

    let hasBrandNew = false;
    sortedDocs.forEach((docSnap) => {
      const data = docSnap.data();
      const roomId = docSnap.id;
      const createdMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : now;

      if (!knownRoomIds.has(roomId)) {
        knownRoomIds.add(roomId);
        // Only chime for newly created calls or post-initial live arrivals
        if (!isInitialSnapshot || (now - createdMs <= 5 * 60 * 1000)) {
          hasBrandNew = true;
        }
      }

      renderRoomItem(roomId, data);
    });

    isInitialSnapshot = false;

    if (hasBrandNew) {
      playIncomingChime();
      showNewCallToast();
    }
  });
}

async function clearStaleRooms() {
  if (!staleRoomIds.length) return;
  const targets = [...staleRoomIds];
  if (clearStaleBtn) {
    clearStaleBtn.disabled = true;
    clearStaleBtn.textContent = 'جاري التنظيف…';
  }
  await Promise.all(targets.map(id => dismissRoom(id)));
  if (clearStaleBtn) {
    clearStaleBtn.disabled = false;
  }
}

const LANG_NAMES = {
  'en': 'English 🇬🇧',
  'fr': 'Français 🇫🇷',
  'es': 'Español 🇪🇸',
  'de': 'Deutsch 🇩🇪',
  'it': 'Italiano 🇮🇹',
  'zh': '中文 🇨🇳',
  'ja': '日本語 🇯🇵',
  'ru': 'Русский 🇷🇺',
  'pt': 'Português 🇵🇹',
  'nl': 'Nederlands 🇳🇱',
  'tr': 'Türkçe 🇹🇷',
  'ar-MA': 'الدارجة 🇲🇦'
};

function renderRoomItem(roomId, data) {
  const tLang = data.touristLang || 'en';
  const callMode = data.callMode || 'video';
  const langLabel = LANG_NAMES[tLang] || tLang;
  const isVideo = callMode !== 'audio';
  const createdMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now();
  const ageMin = Math.max(0, Math.floor((Date.now() - createdMs) / 60000));
  const time = data.createdAt?.toDate ? data.createdAt.toDate().toLocaleTimeString('ar-MA', { hour: '2-digit', minute: '2-digit' }) : 'الآن';
  const ageBadge = ageMin <= 2 ? '<span style="background:#3d7a52;color:#fff;padding:2px 8px;border-radius:999px;font-size:11px;">جديد الآن</span>' : `<span style="color:#888;font-size:11px;">منذ ${ageMin} د</span>`;

  const item = document.createElement('div');
  item.className = 'room-item';
  item.innerHTML = `
    <div class="room-info">
      <div class="room-id">${roomId} ${ageBadge}</div>
      <div class="room-details">
        <span class="lang-pill">🌐 لغة السائح: ${langLabel}</span>
        <span>${isVideo ? '📹 فيديو' : '📞 صوت'}</span>
        <span>⏰ ${time}</span>
      </div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <button class="accept-btn" data-room="${roomId}" data-lang="${tLang}" data-mode="${callMode}">
        <span>📞</span>
        <span>قبول وبدء الترجمة</span>
      </button>
      <button class="dismiss-btn" data-room="${roomId}" title="إزالة" style="background:#eee;color:#555;border:none;padding:10px 12px;border-radius:8px;cursor:pointer;font-weight:700;">✕</button>
    </div>
  `;
  roomsList.appendChild(item);
}

async function dismissRoom(roomId) {
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'ended',
      endedAt: serverTimestamp()
    });
  } catch (err) {
    console.warn('[owner] Dismiss room error:', err.message);
  }
}

function showNewCallToast() {
  const existing = document.querySelector('.owner-new-call-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'owner-new-call-toast';
  toast.innerHTML = '🔔 مكالمة واردة جديدة من سائح!';
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 6000);
}

// ── Accept Call ─────────────────────────────────────────────────
async function acceptCall(roomId, tLang, callMode = 'video') {
  if (isAcceptingCall) return;
  isAcceptingCall = true;
  try {
    // Reset teardown & listener state for a clean call
    if (unsubRoom) {
      unsubRoom();
      unsubRoom = null;
    }
    if (callCtx) callCtx.hungUp = false;

    currentRoomId = roomId;
    currentTouristLang = tLang || 'en';
    ownerHasSentAnswer = false;
    ownerDataChannel = null;
    processedCandidates.clear();
    processedMessages.clear();

    if (ownerTouristLangBadge) {
      ownerTouristLangBadge.textContent = LANG_NAMES[currentTouristLang] || currentTouristLang;
    }

    await fetchTurnCredentials();

    const roomRef = doc(db, 'rooms', roomId);
    await updateDoc(roomRef, {
      guestJoined: true,
      status: 'connecting',
      updatedAt: serverTimestamp()
    });

    dashboardSection.style.display = 'none';
    ownerVideoPanel.style.display = 'flex';
    ownerRemoteWaiting.style.display = 'block';
    ownerRemoteVideo.style.display = 'none';
    updateOwnerStatus('waiting', 'جاري تشغيل الكاميرا والميكروفون…');

    const wantVideo = callMode !== 'audio';
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        ownerLocalStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: wantVideo });
        ownerLocalVideo.srcObject = ownerLocalStream;
        ownerLocalVideo.style.display = wantVideo ? 'block' : 'none';
        if (!wantVideo) {
          ownerLocalWaiting.innerHTML = '<div class="icon">🎙️</div><span>مكالمة صوتية — الميكروفون مفعّل</span>';
          ownerLocalWaiting.style.display = 'flex';
        } else {
          ownerLocalWaiting.style.display = 'none';
        }
      } catch (_) {
        try {
          ownerLocalStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          ownerLocalVideo.style.display = 'none';
          ownerLocalWaiting.innerHTML = '<div class="icon">🎙️</div><span>الصوت فقط مفعّل</span>';
        } catch (err) {
          console.error('[owner] Media error:', err);
          ownerLocalStream = null;
          ownerLocalWaiting.innerHTML = '<div class="icon">💬</div><span>يمكنك التحدث عبر الكتابة وأزرار الضيافة أدناه</span>';
        }
      }
    } else {
      ownerLocalStream = null;
      ownerLocalWaiting.innerHTML = '<div class="icon">💬</div><span>الميكروفون غير متاح — يمكنك استخدام الكتابة وأزرار الضيافة</span>';
    }

    createOwnerPeerConnection();
    startOwnerRoomListener();

    updateOwnerStatus('connecting', 'جاري إنشاء الاتصال بالزائر…');
  } catch (err) {
    console.error('[owner] acceptCall error:', err);
    alert('تعذر قبول المكالمة: ' + err.message);
  } finally {
    isAcceptingCall = false;
  }
}

// ── WebRTC PeerConnection ───────────────────────────────────────
function createOwnerPeerConnection() {
  if (ownerPc) {
    ownerPc.close();
    ownerPc = null;
  }

  ownerRemoteDescriptionSet = false;
  ownerCandidateQueue = [];

  ownerPc = new RTCPeerConnection({ iceServers: buildIceServers() });

  ownerPc.ondatachannel = (event) => {
    ownerDataChannel = event.channel;
    ownerDataChannel.onopen = () => console.log('[owner] DataChannel connected');
    ownerDataChannel.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        const msgKey = `${msg.sender}_${msg.timestamp}_${msg.original}`;
        if (processedMessages.has(msgKey)) return;
        processedMessages.add(msgKey);
        handleIncomingMessage(msg);
      } catch (_) {}
    };
  };

  if (ownerLocalStream) {
    ownerLocalStream.getTracks().forEach(track => ownerPc.addTrack(track, ownerLocalStream));
  }

  ownerPc.ontrack = (event) => {
    if (event.streams && event.streams[0]) {
      ownerRemoteStream = event.streams[0];
      ownerRemoteVideo.srcObject = ownerRemoteStream;
      ownerRemoteVideo.style.display = 'block';
      ownerRemoteWaiting.style.display = 'none';
    }
  };

  ownerPc.onicecandidate = (event) => {
    if (event.candidate) {
      sendOwnerIceCandidate(event.candidate);
    }
  };

  ownerPc.oniceconnectionstatechange = () => {
    const state = ownerPc.iceConnectionState;
    if (state === 'connected' || state === 'completed') {
      updateOwnerStatus('connected', '🟢 متصل — الترجمة الفورية بالدارجة المغربية جاهزة');
      if (!speechRecognizer && translationEnabled) startHostSpeechRecognition();
    } else if (state === 'disconnected') {
      updateOwnerStatus('connecting', '🔄 جاري إعادة الاتصال…');
    } else if (state === 'failed') {
      updateOwnerStatus('failed', '⚠️ تعذر ربط الفيديو عبر الشبكة — المحادثة النصية والترجمة الفورية ما زالتا شغالتين');
      if (!speechRecognizer && translationEnabled) startHostSpeechRecognition();
    }
  };
}

// ── Unified Single Room Listener for Host ───────────────────────
function startOwnerRoomListener() {
  const roomRef = doc(db, 'rooms', currentRoomId);

  unsubRoom = onSnapshot(roomRef, async (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();

    if (data.status === 'ended') {
      hangup('remote-ended', callCtx);
      return;
    }

    if (data.touristLang) {
      currentTouristLang = data.touristLang;
      if (ownerTouristLangBadge) ownerTouristLangBadge.textContent = LANG_NAMES[currentTouristLang] || currentTouristLang;
    }

    // Ingest tourist candidates
    if (Array.isArray(data.touristCandidates)) {
      for (const candData of data.touristCandidates) {
        const key = JSON.stringify(candData);
        if (processedCandidates.has(key)) continue;
        processedCandidates.add(key);

        const candidate = new RTCIceCandidate(candData);
        if (ownerRemoteDescriptionSet && ownerPc) {
          ownerPc.addIceCandidate(candidate).catch(() => {});
        } else {
          ownerCandidateQueue.push(candidate);
        }
      }
    }

    // Ingest messages
    if (Array.isArray(data.messages)) {
      for (const msg of data.messages) {
        const msgKey = `${msg.sender}_${msg.timestamp}_${msg.original}`;
        if (!processedMessages.has(msgKey)) {
          processedMessages.add(msgKey);
          handleIncomingMessage(msg);
        }
      }
    }

    // Owner: offer received -> create answer
    if (data.offer && !data.answer && !ownerHasSentAnswer && !ownerRemoteDescriptionSet) {
      try {
        await handleOwnerOffer(data.offer);
      } catch (err) {
        console.error('[owner] handleOwnerOffer error:', err);
        updateOwnerStatus('failed', 'خطأ في الرد على المكالمة: ' + err.message);
      }
    }
  }, (err) => {
    console.warn('[owner] Room listener error:', err.message);
  });
}

async function handleOwnerOffer(offer) {
  if (ownerHasSentAnswer) return;
  ownerHasSentAnswer = true;

  updateOwnerStatus('connecting', 'جاري ضبط إعدادات الاتصال…');

  await ownerPc.setRemoteDescription(new RTCSessionDescription(offer));
  ownerRemoteDescriptionSet = true;
  flushOwnerCandidateQueue();

  const answer = await ownerPc.createAnswer();
  await ownerPc.setLocalDescription(answer);

  const answerPayload = { type: answer.type, sdp: answer.sdp };
  const roomRef = doc(db, 'rooms', currentRoomId);
  await updateDoc(roomRef, {
    answer: answerPayload,
    status: 'connected',
    updatedAt: serverTimestamp()
  });

  if (!speechRecognizer && translationEnabled) {
    startHostSpeechRecognition();
  }
}

function flushOwnerCandidateQueue() {
  if (!ownerPc || ownerCandidateQueue.length === 0) return;
  for (const c of ownerCandidateQueue) {
    ownerPc.addIceCandidate(c).catch(() => {});
  }
  ownerCandidateQueue = [];
}

async function sendOwnerIceCandidate(candidate) {
  const roomRef = doc(db, 'rooms', currentRoomId);
  const candPayload = candidate.toJSON ? candidate.toJSON() : {
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex
  };
  try {
    await updateDoc(roomRef, {
      ownerCandidates: arrayUnion(candPayload)
    });
  } catch (err) {
    console.warn('[owner] sendIceCandidate error:', err.message);
  }
}

// ── Host Speech Recognition in Moroccan Darija ─────────────────
function startHostSpeechRecognition() {
  if (speechRecognizer) speechRecognizer.stop();

  speechRecognizer = createSpeechRecognizer({
    lang: 'ar-MA',
    onInterim: (interim) => {
      ownerLocalSubText.textContent = interim;
      ownerLocalSubtitle.classList.add('visible');
    },
    onFinal: async (finalText) => {
      ownerLocalSubText.textContent = finalText;
      ownerLocalSubtitle.classList.add('visible');
      setTimeout(() => ownerLocalSubtitle.classList.remove('visible'), 5000);

      if (!translationEnabled) return;
      await broadcastHostUtterance(finalText);
    },
    onError: (err) => console.warn('[owner] Host speech error:', err)
  });

  if (speechRecognizer) {
    speechRecognizer.start();
    console.log('[owner] Host speech recognition active in Darija');
  }
}

async function broadcastHostUtterance(darijaText) {
  ownerHostTranscript.textContent = darijaText;

  // Translate Moroccan Darija -> Tourist Language
  const translated = await translateText(darijaText, 'ar-MA', currentTouristLang);

  const payload = {
    sender: 'owner',
    original: darijaText,
    translated: translated,
    lang: 'ar-MA',
    targetLang: currentTouristLang,
    timestamp: Date.now()
  };

  const msgKey = `${payload.sender}_${payload.timestamp}_${payload.original}`;
  processedMessages.add(msgKey);

  // Instant send via WebRTC DataChannel (0ms)
  if (ownerDataChannel && ownerDataChannel.readyState === 'open') {
    ownerDataChannel.send(JSON.stringify(payload));
  }

  // Update room document messages array
  try {
    const roomRef = doc(db, 'rooms', currentRoomId);
    await updateDoc(roomRef, {
      messages: arrayUnion(payload)
    });
  } catch (err) {
    console.warn('[owner] Message save error:', err);
  }

  handleIncomingMessage(payload);
}

// ── Real-Time Messages & Captions Handling ──────────────────────
async function handleIncomingMessage(msg) {
  if (!msg) return;

  // 1. Message from Tourist -> Host sees translation in Arabic/Darija
  if (msg.sender === 'tourist') {
    let displayText = msg.translated || msg.original;

    if (!msg.translated) {
      displayText = await translateText(msg.original, msg.lang || currentTouristLang, 'ar-MA');
    }

    // Show floating subtitle on Tourist's video
    ownerRemoteSubText.textContent = displayText;
    ownerRemoteSubtitle.classList.add('visible');
    setTimeout(() => ownerRemoteSubtitle.classList.remove('visible'), 7000);

    // Show in transcript box
    ownerTouristTranscript.textContent = `${displayText} (بلغة الزائر: "${msg.original}")`;

    // Speak in Arabic via TTS if enabled
    if (ttsEnabled && displayText) {
      speakText(displayText, 'ar-MA');
    }
  }

  // 2. Message from Host -> update local box
  if (msg.sender === 'owner') {
    ownerHostTranscript.textContent = `${msg.original} ➔ الترجمة للسائح: "${msg.translated}"`;
  }
}

// ── Quick Hospitality Phrases & Chat ────────────────────────────
async function sendPhraseDirectly(phrase) {
  ownerLocalSubText.textContent = phrase;
  ownerLocalSubtitle.classList.add('visible');
  setTimeout(() => ownerLocalSubtitle.classList.remove('visible'), 4000);
  await broadcastHostUtterance(phrase);
}

async function sendHostMessage() {
  const text = ownerChatInput?.value?.trim();
  if (!text) return;
  ownerChatInput.value = '';
  await broadcastHostUtterance(text);
}

// ── UI Helpers ──────────────────────────────────────────────────
function updateOwnerStatus(state, text) {
  if (ownerStatus) ownerStatus.className = 'status-row ' + state;
  if (ownerStatusText) ownerStatusText.textContent = text;
}

function toggleMute() {
  if (!ownerLocalStream) return;
  muted = !muted;
  ownerLocalStream.getAudioTracks().forEach(t => t.enabled = !muted);
  ownerMuteBtn.textContent = muted ? '🔇 رفع الكتم' : '🎤 كتم';
  ownerMuteBtn.classList.toggle('active', muted);
}

function toggleCamera() {
  if (!ownerLocalStream) return;
  cameraOff = !cameraOff;
  ownerLocalStream.getVideoTracks().forEach(t => t.enabled = !cameraOff);
  ownerCameraBtn.textContent = cameraOff ? '📷 تشغيل الكاميرا' : '📷 إيقاف الكاميرا';
  ownerCameraBtn.classList.toggle('active', cameraOff);
  ownerLocalVideo.style.display = cameraOff ? 'none' : 'block';
  ownerLocalWaiting.style.display = cameraOff ? 'block' : 'none';
}

function toggleTrans() {
  translationEnabled = !translationEnabled;
  ownerTransBtn.textContent = translationEnabled ? '🌐 الترجمة: مفعّلة' : '🌐 الترجمة: معطّلة';
  ownerTransBtn.classList.toggle('off', !translationEnabled);
}

function toggleTts() {
  ttsEnabled = !ttsEnabled;
  ownerTtsBtn.textContent = ttsEnabled ? '🔊 الصوت: مفعّل' : '🔇 الصوت: صامت';
}

function endOwnerUI(reason) {
  console.log('[owner] Call ended. Reason:', reason);
  updateOwnerStatus('ended', 'انتهت المكالمة');
  if (speechRecognizer) {
    speechRecognizer.stop();
    speechRecognizer = null;
  }

  ownerLocalVideo.srcObject = null;
  ownerRemoteVideo.srcObject = null;
  ownerLocalVideo.style.display = 'none';
  ownerRemoteVideo.style.display = 'none';
  ownerRemoteWaiting.style.display = 'block';

  setTimeout(() => {
    ownerVideoPanel.style.display = 'none';
    dashboardSection.style.display = 'block';
    startWaitingRoomsListener();
  }, 2000);
}

// Cleanup on exit
window.addEventListener('pagehide', () => hangup('page-closed', callCtx));

// Start
initOwner();
