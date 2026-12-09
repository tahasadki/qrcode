// signaling.js — Shared call teardown for both call pages (call.html tourist + owner.html).
// Exports hangup(reason, ctx). ctx is a page-owned object that proxies call state.

import { doc, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

export async function hangup(reason, ctx) {
  if (!ctx || ctx.hungUp) return;
  ctx.hungUp = true;

  console.log('[call] hangup:', reason);

  // 1. Stop all media tracks
  for (const stream of [ctx.localStream, ctx.remoteStream]) {
    if (!stream) continue;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch (err) {
        console.warn('[call] hangup: track stop error', err);
      }
    }
  }
  ctx.localStream = null;
  ctx.remoteStream = null;

  // 2. Close RTCPeerConnection
  if (ctx.pc) {
    try {
      ctx.pc.close();
    } catch (err) {
      console.warn('[call] hangup: pc close error', err);
    }
    ctx.pc = null;
  }

  // 3. Unsubscribe all listeners
  if (ctx.unsubRoom) {
    try { ctx.unsubRoom(); } catch (_) {}
    ctx.unsubRoom = null;
  }
  if (ctx.unsubCandidates) {
    try { ctx.unsubCandidates(); } catch (_) {}
    ctx.unsubCandidates = null;
  }
  if (ctx.unsubMessages) {
    try { ctx.unsubMessages(); } catch (_) {}
    ctx.unsubMessages = null;
  }

  // 4. Mark room as ended in Firestore (skip if remote side already ended it)
  if (ctx.db && ctx.roomId && reason !== 'remote-ended') {
    try {
      await updateDoc(doc(ctx.db, 'rooms', ctx.roomId), {
        status: 'ended',
        endedAt: serverTimestamp()
      });
    } catch (err) {
      console.warn('[call] hangup: update room ended error', err.message);
    }
  }

  // 5. Clear video elements
  if (ctx.localVideo) ctx.localVideo.srcObject = null;
  if (ctx.remoteVideo) ctx.remoteVideo.srcObject = null;

  // 6. UI callback
  if (ctx.statusText) ctx.statusText.textContent = 'انتهت المكالمة';
  if (typeof ctx.onEnded === 'function') {
    try {
      ctx.onEnded(reason);
    } catch (_) {}
  }
}
