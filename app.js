/**
 * WatchTogether - Cross-Platform Synchronized Video Player
 * Supports iOS Safari, Android Chrome, and Windows Desktop Browsers
 */

// ============================================================================
// APP CONFIG & STATE
// ============================================================================
const state = {
  roomId: 'lounge',
  clientId: null,
  isHost: false,
  roomLocked: false,
  nickname: 'Viewer',
  avatar: '🎬',
  currentSourceType: 'mp4', // 'mp4' | 'youtube' | 'local'
  videoTitle: 'Big Buck Bunny (Sample)',
  isPlaying: false,
  isRemoteUpdating: false,
  ws: null,
  ytPlayer: null,
  ytReady: false,
  broadcastChannel: null,
  soundEnabled: true,
  lastSyncTime: 0,

  // Real-Time WebRTC Voice Chat State
  inVoice: false,
  isMicMuted: false,
  isDeafened: false,
  localAudioStream: null,
  peerConnections: new Map(), // peerId -> RTCPeerConnection
  remoteAudioElements: new Map(), // peerId -> HTMLAudioElement
  voiceUsers: new Map(), // peerId -> { id, nickname, avatar, isMuted, isSpeaking }
  audioAnalyser: null,
  speechInterval: null
};

// DOM Elements
const el = {
  connectionStatus: document.getElementById('connectionStatus'),
  currentRoomIdText: document.getElementById('currentRoomIdText'),
  btnCopyRoom: document.getElementById('btnCopyRoom'),
  btnOpenQr: document.getElementById('btnOpenQr'),
  btnManualResync: document.getElementById('btnManualResync'),
  myAvatar: document.getElementById('myAvatar'),
  myName: document.getElementById('myName'),
  btnChangeProfile: document.getElementById('btnChangeProfile'),

  // Voice Chat Elements
  voiceDock: document.getElementById('voiceDock'),
  btnJoinVoice: document.getElementById('btnJoinVoice'),
  voiceActiveGroup: document.getElementById('voiceActiveGroup'),
  btnToggleMic: document.getElementById('btnToggleMic'),
  btnToggleDeafen: document.getElementById('btnToggleDeafen'),
  btnLeaveVoice: document.getElementById('btnLeaveVoice'),
  voiceSpeakersHud: document.getElementById('voiceSpeakersHud'),

  mainVideo: document.getElementById('mainVideo'),
  youtubeContainer: document.getElementById('youtubePlayerContainer'),
  videoContainer: document.getElementById('videoContainer'),
  reactionsLayer: document.getElementById('reactionsLayer'),
  centerPlayOverlay: document.getElementById('centerPlayOverlay'),
  bigPlayBtn: document.getElementById('bigPlayBtn'),
  videoToast: document.getElementById('videoToast'),
  hostLockBadge: document.getElementById('hostLockBadge'),
  soundPrompt: document.getElementById('soundPrompt'),
  btnEnableAudio: document.getElementById('btnEnableAudio'),

  // Controls
  playerControls: document.getElementById('playerControls'),
  progressContainer: document.getElementById('progressContainer'),
  progressBuffer: document.getElementById('progressBuffer'),
  progressPlayed: document.getElementById('progressPlayed'),
  progressScrubber: document.getElementById('progressScrubber'),
  progressTooltip: document.getElementById('progressTooltip'),
  btnPlayPause: document.getElementById('btnPlayPause'),
  btnRewind: document.getElementById('btnRewind'),
  btnForward: document.getElementById('btnForward'),
  btnMute: document.getElementById('btnMute'),
  volSlider: document.getElementById('volSlider'),
  currentTime: document.getElementById('currentTime'),
  durationTime: document.getElementById('durationTime'),
  currentVideoTitle: document.getElementById('currentVideoTitle'),
  btnHostLockToggle: document.getElementById('btnHostLockToggle'),
  btnPip: document.getElementById('btnPip'),
  btnTheater: document.getElementById('btnTheater'),
  btnFullscreen: document.getElementById('btnFullscreen'),

  // Reactions & Tabs
  emojiCluster: document.getElementById('emojiCluster'),
  chatMessages: document.getElementById('chatMessages'),
  chatForm: document.getElementById('chatForm'),
  chatInput: document.getElementById('chatInput'),
  unreadBadge: document.getElementById('unreadBadge'),
  participantCount: document.getElementById('participantCount'),
  userCountSub: document.getElementById('userCountSub'),
  participantsList: document.getElementById('participantsList'),
  btnShareNative: document.getElementById('btnShareNative'),
  btnShowQrInside: document.getElementById('btnShowQrInside'),

  // Custom Videos / Playlist
  inputCustomUrl: document.getElementById('inputCustomUrl'),
  btnLoadCustomVideo: document.getElementById('btnLoadCustomVideo'),
  localVideoPicker: document.getElementById('localVideoPicker'),
  presetVideosList: document.getElementById('presetVideosList'),

  // Modals
  profileModal: document.getElementById('profileModal'),
  btnCloseProfile: document.getElementById('btnCloseProfile'),
  btnCancelProfile: document.getElementById('btnCancelProfile'),
  btnSaveProfile: document.getElementById('btnSaveProfile'),
  inputNickname: document.getElementById('inputNickname'),
  avatarGrid: document.getElementById('avatarGrid'),

  qrModal: document.getElementById('qrModal'),
  btnCloseQr: document.getElementById('btnCloseQr'),
  qrContainer: document.getElementById('qrContainer'),
  qrDirectUrl: document.getElementById('qrDirectUrl'),
  btnCopyQrUrl: document.getElementById('btnCopyQrUrl')
};

// ============================================================================
// AUDIO SYNTHESIZER (Web Audio API - Works offline with zero assets)
// ============================================================================
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type = 'pop') {
  if (!state.soundEnabled || audioCtx.state === 'suspended') return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === 'pop') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
    osc.start(now);
    osc.stop(now + 0.08);
  } else if (type === 'ding') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(784, now); // G5
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.start(now);
    osc.stop(now + 0.35);
  } else if (type === 'action') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.linearRampToValueAtTime(540, now + 0.1);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
    osc.start(now);
    osc.stop(now + 0.1);
  }
}

// Unlock audio on iOS touch
document.addEventListener('touchstart', function unlockAudio() {
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  document.removeEventListener('touchstart', unlockAudio);
}, { passive: true });

// ============================================================================
// TOAST & NOTIFICATIONS
// ============================================================================
let toastTimer = null;
function showToast(msg, duration = 2500) {
  if (toastTimer) clearTimeout(toastTimer);
  el.videoToast.textContent = msg;
  el.videoToast.classList.add('show');
  toastTimer = setTimeout(() => {
    el.videoToast.classList.remove('show');
  }, duration);
}

// ============================================================================
// PROFILE & LOCAL STORAGE
// ============================================================================
function initProfile() {
  const savedName = localStorage.getItem('wt_nickname');
  const savedAvatar = localStorage.getItem('wt_avatar');

  if (savedName) state.nickname = savedName;
  else state.nickname = 'Watcher ' + Math.floor(1000 + Math.random() * 9000);

  const avatars = ['🎬', '🍿', '🐱', '🦊', '🐼', '🚀', '👾', '⭐', '🎧', '⚡'];
  if (savedAvatar) state.avatar = savedAvatar;
  else state.avatar = avatars[Math.floor(Math.random() * avatars.length)];

  el.myName.textContent = state.nickname;
  el.myAvatar.textContent = state.avatar;
}

function openProfileModal() {
  el.inputNickname.value = state.nickname;
  const btns = el.avatarGrid.querySelectorAll('.avatar-option');
  btns.forEach(b => {
    b.classList.toggle('selected', b.textContent === state.avatar);
  });
  el.profileModal.classList.remove('hidden');
}

function closeProfileModal() {
  el.profileModal.classList.add('hidden');
}

function saveProfile() {
  const newName = el.inputNickname.value.trim();
  if (newName) {
    state.nickname = newName;
    localStorage.setItem('wt_nickname', newName);
  }
  const selectedAvatarBtn = el.avatarGrid.querySelector('.avatar-option.selected');
  if (selectedAvatarBtn) {
    state.avatar = selectedAvatarBtn.textContent;
    localStorage.setItem('wt_avatar', state.avatar);
  }
  el.myName.textContent = state.nickname;
  el.myAvatar.textContent = state.avatar;
  closeProfileModal();

  // Inform room about update
  sendRoomMessage({
    type: 'chat_message',
    text: `changed display name to ${state.nickname} ${state.avatar}`
  });
}

// ============================================================================
// ROOM ID & ROUTING
// ============================================================================
function initRoomId() {
  const params = new URLSearchParams(window.location.search);
  let room = params.get('room') || window.location.hash.replace('#', '');
  if (!room) {
    room = 'room-' + Math.random().toString(36).substring(2, 7);
    const newUrl = `${window.location.pathname}?room=${room}`;
    window.history.replaceState(null, '', newUrl);
  }
  state.roomId = room;
  el.currentRoomIdText.textContent = room;
}

function getShareableUrl() {
  return `${window.location.origin}${window.location.pathname}?room=${state.roomId}`;
}

// ============================================================================
// REAL-TIME SYNCHRONIZATION (WEBSOCKET + FALLBACK)
// ============================================================================
function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}`;

  try {
    state.ws = new WebSocket(wsUrl);

    state.ws.onopen = () => {
      updateConnectionStatus(true, 'Connected');
      // Join Room
      state.ws.send(JSON.stringify({
        type: 'join',
        roomId: state.roomId,
        nickname: state.nickname,
        avatar: state.avatar,
        videoUrl: el.mainVideo.currentSrc || el.mainVideo.src,
        videoType: state.currentSourceType,
        videoTitle: state.videoTitle
      }));
    };

    state.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } catch (err) {
        console.error('WS Parse Error:', err);
      }
    };

    state.ws.onclose = () => {
      updateConnectionStatus(false, 'Reconnecting...');
      // Reconnect after 3s
      setTimeout(connectWebSocket, 3000);
    };

    state.ws.onerror = () => {
      updateConnectionStatus(false, 'Offline / Local P2P');
      initBroadcastChannelFallback();
    };
  } catch (e) {
    console.warn('WebSocket not available, falling back to local channel:', e);
    initBroadcastChannelFallback();
  }
}

// Fallback for multi-tab synchronization if server is not run
function initBroadcastChannelFallback() {
  if (window.BroadcastChannel && !state.broadcastChannel) {
    state.broadcastChannel = new BroadcastChannel(`watchtogether_${state.roomId}`);
    state.broadcastChannel.onmessage = (e) => {
      handleServerMessage(e.data);
    };
  }
}

function sendRoomMessage(payload) {
  payload.roomId = state.roomId;
  payload.senderId = state.clientId;
  payload.senderName = state.nickname;

  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(payload));
  } else if (state.broadcastChannel) {
    state.broadcastChannel.postMessage(payload);
  }
}

function updateConnectionStatus(online, label) {
  const dot = el.connectionStatus.querySelector('.status-dot');
  const txt = el.connectionStatus.querySelector('.status-label');
  if (online) {
    el.connectionStatus.style.background = 'rgba(16, 185, 129, 0.1)';
    dot.style.background = '#10b981';
    txt.textContent = label || 'Synced Live';
  } else {
    el.connectionStatus.style.background = 'rgba(239, 68, 68, 0.1)';
    dot.style.background = '#ef4444';
    txt.textContent = label || 'Offline';
  }
}

// Handle incoming events from Server or Peers
function handleServerMessage(msg) {
  switch (msg.type) {
    case 'init': {
      state.clientId = msg.clientId;
      state.isHost = msg.isHost;
      state.roomLocked = msg.roomLocked;
      updateHostLockUI();
      renderParticipants(msg.participants);

      if (msg.video) {
        syncVideoState(msg.video, true);
      }
      showToast(state.isHost ? '👑 You are the room host!' : 'Joined synchronized room');
      break;
    }

    case 'sync_action': {
      handleRemoteSyncAction(msg);
      break;
    }

    case 'sync_state': {
      if (msg.video) {
        syncVideoState(msg.video, false);
      }
      break;
    }

    case 'chat_message': {
      appendChatMessage(msg);
      playSound('ding');
      break;
    }

    case 'reaction': {
      triggerFloatingReaction(msg.emoji);
      playSound('pop');
      break;
    }

    case 'user_joined': {
      showToast(`👋 ${msg.user.nickname} joined`);
      renderParticipants(msg.participants);
      break;
    }

    case 'user_left': {
      showToast(`${msg.nickname} left`);
      renderParticipants(msg.participants);
      break;
    }

    case 'host_transferred': {
      if (msg.newHostId === state.clientId) {
        state.isHost = true;
        showToast('👑 You are now the room host!');
      } else {
        showToast(`👑 ${msg.newHostName} is now the host`);
      }
      updateHostLockUI();
      break;
    }

    case 'room_lock_changed': {
      state.roomLocked = msg.locked;
      updateHostLockUI();
      showToast(msg.locked ? `🔒 Room locked by ${msg.by}` : `🔓 Room unlocked by ${msg.by}`);
      break;
    }

    // --- WEBRTC VOICE CHAT EVENTS ---
    case 'voice_room_peers': {
      handleVoiceRoomPeers(msg.peers);
      break;
    }

    case 'voice_user_joined': {
      handleVoiceUserJoined(msg.user);
      if (msg.participants) renderParticipants(msg.participants);
      break;
    }

    case 'voice_user_left': {
      handleVoiceUserLeft(msg.userId, msg.nickname);
      if (msg.participants) renderParticipants(msg.participants);
      break;
    }

    case 'voice_signal': {
      handleVoiceSignal(msg.from, msg.signal);
      break;
    }

    case 'voice_mute_changed': {
      handleVoiceMuteChanged(msg.userId, msg.isMuted);
      if (msg.participants) renderParticipants(msg.participants);
      break;
    }

    case 'error': {
      showToast(`⚠️ ${msg.message}`);
      break;
    }
  }
}

function updateHostLockUI() {
  if (state.roomLocked) {
    el.hostLockBadge.classList.remove('hidden');
  } else {
    el.hostLockBadge.classList.add('hidden');
  }

  if (el.btnHostLockToggle) {
    el.btnHostLockToggle.classList.toggle('active', state.roomLocked);
  }
}

// ============================================================================
// VIDEO SYNCHRONIZATION ENGINE
// ============================================================================
function handleRemoteSyncAction(msg) {
  state.isRemoteUpdating = true;
  const { action, time, video, senderName } = msg;

  if (action === 'change_video') {
    showToast(`🎬 ${senderName} changed video: ${video.title}`);
    loadVideoSource(video.url, video.type, video.title, false);
  } else if (action === 'play') {
    showToast(`▶️ ${senderName} played`);
    seekPlayer(time);
    playPlayer();
  } else if (action === 'pause') {
    showToast(`⏸️ ${senderName} paused`);
    seekPlayer(time);
    pausePlayer();
  } else if (action === 'seek') {
    showToast(`⏩ ${senderName} jumped to ${formatTime(time)}`);
    seekPlayer(time);
  }

  setTimeout(() => {
    state.isRemoteUpdating = false;
  }, 300);
}

function syncVideoState(videoData, initial = false) {
  state.isRemoteUpdating = true;

  // If different video, switch source
  if (videoData.url && videoData.url !== getCurrentVideoUrl()) {
    loadVideoSource(videoData.url, videoData.type, videoData.title, false);
  }

  // Sync seek position with tolerance
  const currTime = getPlayerCurrentTime();
  if (Math.abs(currTime - videoData.currentTime) > 1.2) {
    seekPlayer(videoData.currentTime);
  }

  // Sync play/pause
  if (videoData.isPlaying) {
    playPlayer();
  } else {
    pausePlayer();
  }

  setTimeout(() => {
    state.isRemoteUpdating = false;
  }, 400);
}

function broadcastAction(action, time = null) {
  if (state.isRemoteUpdating) return;
  if (state.roomLocked && !state.isHost) {
    showToast('🔒 Only the Host can control playback');
    return;
  }

  const payload = {
    type: 'sync_action',
    action,
    time: typeof time === 'number' ? time : getPlayerCurrentTime(),
    video: {
      url: getCurrentVideoUrl(),
      type: state.currentSourceType,
      title: state.videoTitle,
      currentTime: getPlayerCurrentTime(),
      isPlaying: state.isPlaying
    }
  };

  sendRoomMessage(payload);
}

// ============================================================================
// VIDEO PLAYER ABSTRACTION (HTML5 + YOUTUBE)
// ============================================================================
function getCurrentVideoUrl() {
  if (state.currentSourceType === 'youtube') {
    return el.inputCustomUrl.value || '';
  }
  return el.mainVideo.currentSrc || el.mainVideo.src;
}

function getPlayerCurrentTime() {
  if (state.currentSourceType === 'youtube' && state.ytPlayer && state.ytReady) {
    try { return state.ytPlayer.getCurrentTime() || 0; } catch (e) { return 0; }
  }
  return el.mainVideo.currentTime || 0;
}

function getPlayerDuration() {
  if (state.currentSourceType === 'youtube' && state.ytPlayer && state.ytReady) {
    try { return state.ytPlayer.getDuration() || 0; } catch (e) { return 0; }
  }
  return el.mainVideo.duration || 0;
}

function playPlayer() {
  state.isPlaying = true;
  updatePlayButtonUI(true);

  if (state.currentSourceType === 'youtube' && state.ytPlayer && state.ytReady) {
    state.ytPlayer.playVideo();
  } else {
    const promise = el.mainVideo.play();
    if (promise !== undefined) {
      promise.catch(() => {
        // iOS Safari autoplay blocked -> show tap prompt
        el.soundPrompt.classList.remove('hidden');
      });
    }
  }
}

function pausePlayer() {
  state.isPlaying = false;
  updatePlayButtonUI(false);

  if (state.currentSourceType === 'youtube' && state.ytPlayer && state.ytReady) {
    state.ytPlayer.pauseVideo();
  } else {
    el.mainVideo.pause();
  }
}

function togglePlay() {
  if (state.isPlaying) {
    pausePlayer();
    broadcastAction('pause');
  } else {
    playPlayer();
    broadcastAction('play');
  }
}

function seekPlayer(seconds) {
  if (state.currentSourceType === 'youtube' && state.ytPlayer && state.ytReady) {
    state.ytPlayer.seekTo(seconds, true);
  } else {
    el.mainVideo.currentTime = seconds;
  }
}

function updatePlayButtonUI(playing) {
  // Center big overlay
  const bigPlay = el.bigPlayBtn.querySelector('.play-icon');
  const bigPause = el.bigPlayBtn.querySelector('.pause-icon');
  bigPlay.classList.toggle('hidden', playing);
  bigPause.classList.toggle('hidden', !playing);

  // Bottom controls bar
  const ctrlPlay = el.btnPlayPause.querySelector('.icon-play');
  const ctrlPause = el.btnPlayPause.querySelector('.icon-pause');
  ctrlPlay.classList.toggle('hidden', playing);
  ctrlPause.classList.toggle('hidden', !playing);
}

// Load Video Source: MP4 direct or YouTube
function loadVideoSource(url, type = 'mp4', title = 'Custom Video', broadcast = true) {
  state.currentSourceType = type;
  state.videoTitle = title;
  el.currentVideoTitle.textContent = title;

  // Highlight active preset card if matched
  document.querySelectorAll('.preset-card').forEach(card => {
    card.classList.toggle('active', card.dataset.url === url);
  });

  const ytId = extractYouTubeId(url);

  if (ytId) {
    state.currentSourceType = 'youtube';
    el.mainVideo.classList.add('hidden');
    el.youtubeContainer.classList.remove('hidden');
    el.mainVideo.pause();
    initYouTubePlayer(ytId);
  } else {
    // HTML5 Video
    state.currentSourceType = type;
    el.youtubeContainer.classList.add('hidden');
    el.mainVideo.classList.remove('hidden');
    el.mainVideo.src = url;
    el.mainVideo.load();
    el.mainVideo.play().catch(() => {
      el.soundPrompt.classList.remove('hidden');
    });
  }

  if (broadcast) {
    broadcastAction('change_video', 0);
  }
}

// Extract YouTube ID
function extractYouTubeId(url) {
  if (!url) return null;
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  return match ? match[1] : null;
}

// YouTube Player Initializer
function initYouTubePlayer(videoId) {
  if (state.ytPlayer && typeof state.ytPlayer.loadVideoById === 'function') {
    state.ytPlayer.loadVideoById(videoId);
    state.ytPlayer.playVideo();
    return;
  }

  if (window.YT && window.YT.Player) {
    state.ytPlayer = new window.YT.Player('ytPlayer', {
      videoId: videoId,
      playerVars: {
        autoplay: 1,
        controls: 0,
        disablekb: 1,
        enablejsapi: 1,
        modestbranding: 1,
        playsinline: 1,
        rel: 0
      },
      events: {
        onReady: () => {
          state.ytReady = true;
          state.ytPlayer.playVideo();
        },
        onStateChange: (e) => {
          if (state.isRemoteUpdating) return;
          if (e.data === window.YT.PlayerState.PLAYING) {
            state.isPlaying = true;
            updatePlayButtonUI(true);
            broadcastAction('play');
          } else if (e.data === window.YT.PlayerState.PAUSED) {
            state.isPlaying = false;
            updatePlayButtonUI(false);
            broadcastAction('pause');
          }
        }
      }
    });
  }
}

// ============================================================================
// HTML5 VIDEO EVENTS & SCRUBBER
// ============================================================================
el.mainVideo.addEventListener('play', () => {
  if (!state.isRemoteUpdating) {
    state.isPlaying = true;
    updatePlayButtonUI(true);
    broadcastAction('play');
  }
});

el.mainVideo.addEventListener('pause', () => {
  if (!state.isRemoteUpdating) {
    state.isPlaying = false;
    updatePlayButtonUI(false);
    broadcastAction('pause');
  }
});

el.mainVideo.addEventListener('seeked', () => {
  if (!state.isRemoteUpdating) {
    broadcastAction('seek', el.mainVideo.currentTime);
  }
});

el.mainVideo.addEventListener('timeupdate', () => {
  const current = el.mainVideo.currentTime;
  const duration = el.mainVideo.duration || 0;

  if (duration > 0) {
    const percent = (current / duration) * 100;
    el.progressPlayed.style.width = `${percent}%`;
    el.progressScrubber.style.left = `${percent}%`;
    el.currentTime.textContent = formatTime(current);
    el.durationTime.textContent = formatTime(duration);
  }

  // Update buffer bar
  if (el.mainVideo.buffered.length > 0) {
    const bufferedEnd = el.mainVideo.buffered.end(el.mainVideo.buffered.length - 1);
    const bufPercent = (bufferedEnd / duration) * 100;
    el.progressBuffer.style.width = `${bufPercent}%`;
  }
});

// Periodic update for YouTube progress
setInterval(() => {
  if (state.currentSourceType === 'youtube' && state.ytPlayer && state.ytReady) {
    try {
      const current = state.ytPlayer.getCurrentTime() || 0;
      const duration = state.ytPlayer.getDuration() || 0;
      if (duration > 0) {
        const percent = (current / duration) * 100;
        el.progressPlayed.style.width = `${percent}%`;
        el.progressScrubber.style.left = `${percent}%`;
        el.currentTime.textContent = formatTime(current);
        el.durationTime.textContent = formatTime(duration);
      }
    } catch (e) {}
  }
}, 500);

// Scrubber Interaction (Click / Drag on touch & mouse)
let isScrubbing = false;

function handleScrub(e) {
  const rect = el.progressContainer.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const duration = getPlayerDuration();
  const seekTarget = pos * duration;

  el.progressPlayed.style.width = `${pos * 100}%`;
  el.progressScrubber.style.left = `${pos * 100}%`;
  el.currentTime.textContent = formatTime(seekTarget);

  seekPlayer(seekTarget);
  broadcastAction('seek', seekTarget);
}

el.progressContainer.addEventListener('mousedown', (e) => {
  isScrubbing = true;
  handleScrub(e);
});

el.progressContainer.addEventListener('touchstart', (e) => {
  isScrubbing = true;
  handleScrub(e);
}, { passive: true });

window.addEventListener('mousemove', (e) => {
  if (isScrubbing) handleScrub(e);
  // Tooltip
  if (el.progressContainer.matches(':hover')) {
    const rect = el.progressContainer.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const duration = getPlayerDuration();
    el.progressTooltip.textContent = formatTime(pos * duration);
    el.progressTooltip.style.left = `${pos * 100}%`;
  }
});

window.addEventListener('mouseup', () => { isScrubbing = false; });
window.addEventListener('touchend', () => { isScrubbing = false; });

// Controls buttons
el.bigPlayBtn.addEventListener('click', togglePlay);
el.btnPlayPause.addEventListener('click', togglePlay);

el.btnRewind.addEventListener('click', () => {
  const t = Math.max(0, getPlayerCurrentTime() - 10);
  seekPlayer(t);
  broadcastAction('seek', t);
});

el.btnForward.addEventListener('click', () => {
  const t = Math.min(getPlayerDuration(), getPlayerCurrentTime() + 10);
  seekPlayer(t);
  broadcastAction('seek', t);
});

// Volume & Mute
el.volSlider.addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  el.mainVideo.volume = val;
  el.mainVideo.muted = (val === 0);
  updateMuteUI(val === 0);
});

el.btnMute.addEventListener('click', () => {
  el.mainVideo.muted = !el.mainVideo.muted;
  updateMuteUI(el.mainVideo.muted);
});

function updateMuteUI(muted) {
  const volHigh = el.btnMute.querySelector('.vol-high');
  const volMuted = el.btnMute.querySelector('.vol-muted');
  volHigh.classList.toggle('hidden', muted);
  volMuted.classList.toggle('hidden', !muted);
}

// iOS Audio Unlock Prompt
el.btnEnableAudio.addEventListener('click', () => {
  el.soundPrompt.classList.add('hidden');
  el.mainVideo.muted = false;
  el.mainVideo.play();
  if (audioCtx.state === 'suspended') audioCtx.resume();
});

// Picture in Picture
el.btnPip.addEventListener('click', async () => {
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else if (el.mainVideo.requestPictureInPicture) {
      await el.mainVideo.requestPictureInPicture();
    } else if (el.mainVideo.webkitSetPresentationMode) {
      // iOS Safari native PiP
      el.mainVideo.webkitSetPresentationMode(
        el.mainVideo.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture'
      );
    }
  } catch (err) {
    showToast('Picture-in-Picture not supported on this video');
  }
});

// Fullscreen (Cross-Browser iOS, Android, Windows)
el.btnFullscreen.addEventListener('click', toggleFullscreen);

function toggleFullscreen() {
  const doc = document;
  const isFs = doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement;

  if (!isFs) {
    const target = el.videoContainer;
    if (target.requestFullscreen) {
      target.requestFullscreen();
    } else if (target.webkitRequestFullscreen) {
      target.webkitRequestFullscreen();
    } else if (el.mainVideo.webkitEnterFullscreen) {
      // iOS Safari on iPhone
      el.mainVideo.webkitEnterFullscreen();
    }
  } else {
    if (doc.exitFullscreen) doc.exitFullscreen();
    else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
  }
}

// Theater Mode (Windows / Desktop)
el.btnTheater.addEventListener('click', () => {
  document.body.classList.toggle('theater-mode');
  showToast(document.body.classList.contains('theater-mode') ? 'Theater Mode ON' : 'Theater Mode OFF');
});

// Host Lock Toggle
if (el.btnHostLockToggle) {
  el.btnHostLockToggle.addEventListener('click', () => {
    if (!state.isHost) {
      showToast('⚠️ Only the Host can change room locks');
      return;
    }
    sendRoomMessage({ type: 'toggle_lock' });
  });
}

// Manual Resync Button
el.btnManualResync.addEventListener('click', () => {
  sendRoomMessage({ type: 'request_sync' });
  playSound('action');
  showToast('🔄 Requesting instant sync with host...');
});

// ============================================================================
// FLOATING REACTIONS SYSTEM
// ============================================================================
el.emojiCluster.addEventListener('click', (e) => {
  const btn = e.target.closest('.emoji-btn');
  if (!btn) return;
  const emoji = btn.dataset.emoji;

  triggerFloatingReaction(emoji);
  playSound('pop');

  sendRoomMessage({
    type: 'reaction',
    emoji: emoji
  });
});

function triggerFloatingReaction(emoji) {
  const elem = document.createElement('div');
  elem.className = 'flying-emoji';
  elem.textContent = emoji;

  // Randomize launch position & slight tilt
  const randomX = 15 + Math.random() * 70; // 15% to 85% width
  const randomRot = (Math.random() - 0.5) * 36 + 'deg';
  elem.style.left = `${randomX}%`;
  elem.style.setProperty('--rand-rot', randomRot);

  el.reactionsLayer.appendChild(elem);

  // Auto clean-up after animation
  setTimeout(() => {
    elem.remove();
  }, 3300);
}

// ============================================================================
// LIVE CHAT SYSTEM
// ============================================================================
el.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;

  const msgPayload = {
    type: 'chat_message',
    text: text
  };

  sendRoomMessage(msgPayload);
  el.chatInput.value = '';
});

function appendChatMessage(msg) {
  const isMine = msg.senderId === state.clientId;
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${isMine ? 'mine' : ''}`;

  const hostTag = msg.isHost ? `<span class="host-tag">HOST</span>` : '';

  bubble.innerHTML = `
    <div class="bubble-avatar">${escapeHtml(msg.avatar || '🎬')}</div>
    <div class="bubble-content">
      <div class="bubble-meta">
        <span class="bubble-sender">${escapeHtml(msg.senderName || 'Viewer')}</span>
        ${hostTag}
        <span class="bubble-time">${msg.time || ''}</span>
      </div>
      <div class="bubble-text">${escapeHtml(msg.text)}</div>
    </div>
  `;

  el.chatMessages.appendChild(bubble);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

  // Unread badge on mobile if chat tab not active
  const chatPane = document.getElementById('paneChat');
  if (!chatPane.classList.contains('active')) {
    const unread = parseInt(el.unreadBadge.textContent || '0', 10) + 1;
    el.unreadBadge.textContent = unread;
    el.unreadBadge.classList.remove('hidden');
  }
}

// ============================================================================
// ROOM PARTICIPANTS & SHARING
// ============================================================================
function renderParticipants(list = []) {
  if (!list || list.length === 0) {
    list = [{
      id: state.clientId,
      nickname: state.nickname,
      avatar: state.avatar,
      isHost: state.isHost,
      inVoice: state.inVoice,
      isMuted: state.isMicMuted
    }];
  }

  el.participantCount.textContent = list.length;
  el.userCountSub.textContent = list.length;
  el.participantsList.innerHTML = '';

  list.forEach(u => {
    const li = document.createElement('li');
    li.className = 'participant-item';
    li.id = `participant-${u.id}`;
    const isYou = u.id === state.clientId;

    let voiceIcon = '';
    const inVoice = isYou ? state.inVoice : (u.inVoice || state.voiceUsers.has(u.id));
    const isMuted = isYou ? state.isMicMuted : (u.isMuted || state.voiceUsers.get(u.id)?.isMuted);
    const isSpeaking = isYou ? (!state.isMicMuted && state.isSpeaking) : (state.voiceUsers.get(u.id)?.isSpeaking);

    if (inVoice) {
      voiceIcon = isMuted 
        ? '<span class="voice-mic-badge" title="Muted">🔇</span>' 
        : '<span class="voice-mic-badge" title="Voice Active">🎤</span>';
    }

    li.innerHTML = `
      <div class="participant-info">
        <span class="participant-avatar ${isSpeaking ? 'speaking' : ''}">${escapeHtml(u.avatar || '🎬')}</span>
        <span class="participant-name">${escapeHtml(u.nickname || 'Viewer')}</span>
        ${voiceIcon}
      </div>
      <div class="participant-tags">
        ${u.isHost ? '<span class="participant-tag host">Host</span>' : ''}
        ${isYou ? '<span class="participant-tag you">You</span>' : ''}
      </div>
    `;
    el.participantsList.appendChild(li);
  });
}

// Web Share API (native sheet on iOS / Android)
el.btnShareNative.addEventListener('click', async () => {
  const shareUrl = getShareableUrl();
  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Watch Together Stream Room',
        text: `Join my watch party: "${state.videoTitle}"`,
        url: shareUrl
      });
    } catch (e) {}
  } else {
    copyToClipboard(shareUrl);
    showToast('Link copied to clipboard!');
  }
});

// Copy Room Link Button
el.btnCopyRoom.addEventListener('click', (e) => {
  e.stopPropagation();
  copyToClipboard(getShareableUrl());
  showToast('🔗 Room invite link copied!');
});

el.currentRoomIdText.parentElement.addEventListener('click', () => {
  copyToClipboard(getShareableUrl());
  showToast('🔗 Room invite link copied!');
});

// ============================================================================
// QR CODE GENERATOR (Client-side Pure SVG)
// ============================================================================
function generateQrSvg(text) {
  // Simple, ultra-clean QR SVG generation using encoded Google Chart or local API
  const encoded = encodeURIComponent(text);
  return `<img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encoded}" alt="Room QR Code" width="200" height="200" style="border-radius: 8px;">`;
}

function openQrModal() {
  const url = getShareableUrl();
  el.qrDirectUrl.value = url;
  el.qrContainer.innerHTML = generateQrSvg(url);
  el.qrModal.classList.remove('hidden');
}

el.btnOpenQr.addEventListener('click', openQrModal);
el.btnShowQrInside.addEventListener('click', openQrModal);
el.btnCloseQr.addEventListener('click', () => el.qrModal.classList.add('hidden'));
el.btnCopyQrUrl.addEventListener('click', () => {
  copyToClipboard(el.qrDirectUrl.value);
  showToast('URL copied!');
});

// ============================================================================
// PLAYLIST & CUSTOM VIDEO LOADERS
// ============================================================================
// Preset Videos Click
el.presetVideosList.addEventListener('click', (e) => {
  const card = e.target.closest('.preset-card');
  if (!card) return;
  const url = card.dataset.url;
  const title = card.dataset.title;
  loadVideoSource(url, 'mp4', title, true);
  showToast(`Loaded ${title}`);
});

// Custom URL Input
el.btnLoadCustomVideo.addEventListener('click', () => {
  const url = el.inputCustomUrl.value.trim();
  if (!url) return;
  const ytId = extractYouTubeId(url);
  const type = ytId ? 'youtube' : 'mp4';
  const title = ytId ? `YouTube (${ytId})` : url.split('/').pop().split('?')[0] || 'Custom Video';

  loadVideoSource(url, type, title, true);
  showToast(`Loaded custom stream`);
});

// Local File Picker (Zero-bandwidth instant local playback sync)
el.localVideoPicker.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const objectUrl = URL.createObjectURL(file);
  loadVideoSource(objectUrl, 'mp4', file.name, true);
  showToast(`Playing local file: ${file.name}`);
});

// ============================================================================
// NAVIGATION TABS (Mobile / Desktop)
// ============================================================================
document.querySelectorAll('.nav-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));

    tab.classList.add('active');
    const targetId = 'pane' + tab.dataset.tab.charAt(0).toUpperCase() + tab.dataset.tab.slice(1);
    const targetPane = document.getElementById(targetId);
    if (targetPane) targetPane.classList.add('active');

    // Clear unread badge on chat tab click
    if (tab.dataset.tab === 'chat') {
      el.unreadBadge.textContent = '0';
      el.unreadBadge.classList.add('hidden');
    }
  });
});

// Profile Modal Triggers
el.btnChangeProfile.addEventListener('click', openProfileModal);
el.btnCloseProfile.addEventListener('click', closeProfileModal);
el.btnCancelProfile.addEventListener('click', closeProfileModal);
el.btnSaveProfile.addEventListener('click', saveProfile);

el.avatarGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.avatar-option');
  if (!btn) return;
  el.avatarGrid.querySelectorAll('.avatar-option').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
});

// ============================================================================
// KEYBOARD SHORTCUTS (Windows & Desktop)
// ============================================================================
window.addEventListener('keydown', (e) => {
  // Ignore if user is currently typing in input field
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    return;
  }

  switch (e.code) {
    case 'Space':
    case 'KeyK':
      e.preventDefault();
      togglePlay();
      break;
    case 'ArrowLeft':
    case 'KeyJ':
      e.preventDefault();
      seekPlayer(Math.max(0, getPlayerCurrentTime() - 5));
      broadcastAction('seek', getPlayerCurrentTime());
      break;
    case 'ArrowRight':
    case 'KeyL':
      e.preventDefault();
      seekPlayer(Math.min(getPlayerDuration(), getPlayerCurrentTime() + 5));
      broadcastAction('seek', getPlayerCurrentTime());
      break;
    case 'KeyM':
      e.preventDefault();
      el.mainVideo.muted = !el.mainVideo.muted;
      updateMuteUI(el.mainVideo.muted);
      break;
    case 'KeyF':
      e.preventDefault();
      toggleFullscreen();
      break;
    case 'KeyT':
      e.preventDefault();
      document.body.classList.toggle('theater-mode');
      break;
    case 'KeyC':
      e.preventDefault();
      el.chatInput.focus();
      break;
    case 'KeyV':
      e.preventDefault();
      if (state.inVoice) {
        toggleMic();
      } else {
        joinVoiceChat();
      }
      break;
  }
});

// ============================================================================
// UTILITIES
// ============================================================================
function formatTime(seconds) {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text);
  } else {
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
  }
}

// ============================================================================
// REAL-TIME WEBRTC VOICE CHAT ENGINE (iOS, Android, Windows)
// ============================================================================
const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

async function joinVoiceChat() {
  if (state.inVoice) return;

  try {
    // Request microphone access (cross-browser compatible: iOS Safari, Android Chrome, Windows)
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });

    state.localAudioStream = stream;
    state.inVoice = true;
    state.isMicMuted = false;
    state.isDeafened = false;

    // Update UI elements
    el.btnJoinVoice.classList.add('hidden');
    el.voiceActiveGroup.classList.remove('hidden');
    updateMicUI();
    updateDeafenUI();

    // Setup local voice activity detection (speaking indicator)
    setupLocalSpeakingDetection(stream);

    // Send join voice event through signaling
    sendRoomMessage({
      type: 'voice_join',
      isMuted: state.isMicMuted
    });

    playSound('action');
    showToast('🎙️ Connected to Live Voice Chat!');
    updateActiveSpeakersHud();

  } catch (err) {
    console.error('Microphone access failed:', err);
    showToast('⚠️ Microphone permission denied or not available');
  }
}

function leaveVoiceChat() {
  if (!state.inVoice) return;

  // Stop local audio tracks
  if (state.localAudioStream) {
    state.localAudioStream.getTracks().forEach(t => t.stop());
    state.localAudioStream = null;
  }

  // Close all peer connections
  state.peerConnections.forEach((pc) => {
    try { pc.close(); } catch (e) {}
  });
  state.peerConnections.clear();

  // Remove remote audio elements
  state.remoteAudioElements.forEach((audio) => {
    try { audio.srcObject = null; audio.remove(); } catch (e) {}
  });
  state.remoteAudioElements.clear();

  // Clear voice users
  state.voiceUsers.clear();

  // Clear speech detection interval
  if (state.speechInterval) {
    clearInterval(state.speechInterval);
    state.speechInterval = null;
  }

  state.inVoice = false;
  state.isSpeaking = false;

  // Update UI
  el.voiceActiveGroup.classList.add('hidden');
  el.btnJoinVoice.classList.remove('hidden');
  el.btnToggleMic.classList.remove('speaking');
  updateActiveSpeakersHud();

  // Inform room
  sendRoomMessage({ type: 'voice_leave' });
  playSound('pop');
  showToast('Left Voice Chat');
}

function toggleMic() {
  if (!state.inVoice || !state.localAudioStream) return;

  state.isMicMuted = !state.isMicMuted;
  state.localAudioStream.getAudioTracks().forEach(track => {
    track.enabled = !state.isMicMuted;
  });

  updateMicUI();

  sendRoomMessage({
    type: 'voice_mute_state',
    isMuted: state.isMicMuted
  });

  showToast(state.isMicMuted ? '🔇 Microphone Muted' : '🎤 Microphone Active');
  updateActiveSpeakersHud();
}

function updateMicUI() {
  const micOn = el.btnToggleMic.querySelector('.mic-on');
  const micOff = el.btnToggleMic.querySelector('.mic-off');

  micOn.classList.toggle('hidden', state.isMicMuted);
  micOff.classList.toggle('hidden', !state.isMicMuted);
  el.btnToggleMic.classList.toggle('muted', state.isMicMuted);

  if (state.isMicMuted) {
    el.btnToggleMic.classList.remove('speaking');
  }
}

function toggleDeafen() {
  if (!state.inVoice) return;

  state.isDeafened = !state.isDeafened;
  state.remoteAudioElements.forEach(audio => {
    audio.muted = state.isDeafened;
  });

  updateDeafenUI();
  showToast(state.isDeafened ? '🔕 Deafened (Muted all incoming voice)' : '🎧 Undeafened (Hearing voice)');
}

function updateDeafenUI() {
  const deafenOff = el.btnToggleDeafen.querySelector('.deafen-off');
  const deafenOn = el.btnToggleDeafen.querySelector('.deafen-on');

  deafenOff.classList.toggle('hidden', state.isDeafened);
  deafenOn.classList.toggle('hidden', !state.isDeafened);
  el.btnToggleDeafen.classList.toggle('deafened', state.isDeafened);
}

// Setup local Web Audio speech volume detector
function setupLocalSpeakingDetection(stream) {
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.4;
    source.connect(analyser);

    const buffer = new Uint8Array(analyser.frequencyBinCount);

    if (state.speechInterval) clearInterval(state.speechInterval);

    state.speechInterval = setInterval(() => {
      if (!state.inVoice || state.isMicMuted) {
        if (state.isSpeaking) {
          state.isSpeaking = false;
          el.btnToggleMic.classList.remove('speaking');
          updateActiveSpeakersHud();
        }
        return;
      }

      analyser.getByteFrequencyData(buffer);
      let sum = 0;
      for (let i = 0; i < buffer.length; i++) sum += buffer[i];
      const avg = sum / buffer.length;

      const currentlySpeaking = avg > 14; // Speech detection threshold

      if (currentlySpeaking !== state.isSpeaking) {
        state.isSpeaking = currentlySpeaking;
        el.btnToggleMic.classList.toggle('speaking', currentlySpeaking);
        updateActiveSpeakersHud();
      }
    }, 150);
  } catch (e) {
    console.warn('Audio analyser setup failed:', e);
  }
}

// WebRTC Peer Connection Factory
function createPeerConnection(peerId, isInitiator) {
  if (state.peerConnections.has(peerId)) {
    return state.peerConnections.get(peerId);
  }

  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.peerConnections.set(peerId, pc);

  // Add local audio tracks to send to this peer
  if (state.localAudioStream) {
    state.localAudioStream.getAudioTracks().forEach(track => {
      pc.addTrack(track, state.localAudioStream);
    });
  }

  // Handle ICE candidates
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      sendRoomMessage({
        type: 'voice_signal',
        to: peerId,
        signal: { candidate: event.candidate }
      });
    }
  };

  // Handle incoming remote audio stream
  pc.ontrack = (event) => {
    const remoteStream = event.streams[0];
    let audio = state.remoteAudioElements.get(peerId);

    if (!audio) {
      audio = new Audio();
      audio.autoplay = true;
      audio.playsInline = true;
      audio.muted = state.isDeafened;
      document.body.appendChild(audio);
      state.remoteAudioElements.set(peerId, audio);
    }

    audio.srcObject = remoteStream;
    audio.play().catch(e => console.warn('Autoplay remote voice blocked:', e));

    // Remote speaking detection
    setupRemoteSpeakingDetection(peerId, remoteStream);
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      cleanupPeer(peerId);
    }
  };

  // If initiator, create and send offer
  if (isInitiator) {
    pc.createOffer().then(offer => {
      return pc.setLocalDescription(offer);
    }).then(() => {
      sendRoomMessage({
        type: 'voice_signal',
        to: peerId,
        signal: pc.localDescription
      });
    }).catch(err => {
      console.error('Error creating WebRTC offer:', err);
    });
  }

  return pc;
}

// Setup remote speaking detection
function setupRemoteSpeakingDetection(peerId, stream) {
  try {
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.4;
    source.connect(analyser);

    const buffer = new Uint8Array(analyser.frequencyBinCount);

    const interval = setInterval(() => {
      if (!state.peerConnections.has(peerId)) {
        clearInterval(interval);
        return;
      }

      analyser.getByteFrequencyData(buffer);
      let sum = 0;
      for (let i = 0; i < buffer.length; i++) sum += buffer[i];
      const avg = sum / buffer.length;

      const user = state.voiceUsers.get(peerId);
      if (user) {
        const isSpeaking = avg > 14 && !user.isMuted && !state.isDeafened;
        if (user.isSpeaking !== isSpeaking) {
          user.isSpeaking = isSpeaking;
          updateActiveSpeakersHud();
          // Update in participant list if open
          const item = document.getElementById(`participant-${peerId}`);
          if (item) {
            const avatar = item.querySelector('.participant-avatar');
            if (avatar) avatar.classList.toggle('speaking', isSpeaking);
          }
        }
      }
    }, 150);
  } catch (e) {
    console.warn('Remote speech detection error:', e);
  }
}

function cleanupPeer(peerId) {
  if (state.peerConnections.has(peerId)) {
    try { state.peerConnections.get(peerId).close(); } catch (e) {}
    state.peerConnections.delete(peerId);
  }
  if (state.remoteAudioElements.has(peerId)) {
    try {
      const audio = state.remoteAudioElements.get(peerId);
      audio.srcObject = null;
      audio.remove();
    } catch (e) {}
    state.remoteAudioElements.delete(peerId);
  }
  state.voiceUsers.delete(peerId);
  updateActiveSpeakersHud();
}

// Voice Signaling Event Handlers
function handleVoiceRoomPeers(peers = []) {
  peers.forEach(peer => {
    state.voiceUsers.set(peer.id, {
      id: peer.id,
      nickname: peer.nickname,
      avatar: peer.avatar,
      isMuted: peer.isMuted,
      isSpeaking: false
    });

    // We initiate connection to existing peers
    createPeerConnection(peer.id, true);
  });
  updateActiveSpeakersHud();
}

function handleVoiceUserJoined(user) {
  if (!user || user.id === state.clientId) return;

  state.voiceUsers.set(user.id, {
    id: user.id,
    nickname: user.nickname,
    avatar: user.avatar,
    isMuted: user.isMuted,
    isSpeaking: false
  });

  if (state.inVoice) {
    showToast(`🎙️ ${user.nickname} joined Voice Chat`);
    // Prepare receiver connection (they will send offer as the joiner)
    createPeerConnection(user.id, false);
  }

  updateActiveSpeakersHud();
}

function handleVoiceUserLeft(userId, nickname) {
  if (userId === state.clientId) return;
  cleanupPeer(userId);
  showToast(`🎙️ ${nickname || 'Someone'} left Voice Chat`);
  updateActiveSpeakersHud();
}

async function handleVoiceSignal(from, signal) {
  if (!state.inVoice) return;

  let pc = state.peerConnections.get(from);
  if (!pc) {
    pc = createPeerConnection(from, false);
  }

  try {
    if (signal.type === 'offer') {
      await pc.setRemoteDescription(new RTCSessionDescription(signal));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      sendRoomMessage({
        type: 'voice_signal',
        to: from,
        signal: pc.localDescription
      });
    } else if (signal.type === 'answer') {
      await pc.setRemoteDescription(new RTCSessionDescription(signal));
    } else if (signal.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
  } catch (err) {
    console.error('Error handling WebRTC signal:', err);
  }
}

function handleVoiceMuteChanged(userId, isMuted) {
  const user = state.voiceUsers.get(userId);
  if (user) {
    user.isMuted = isMuted;
    if (isMuted) user.isSpeaking = false;
    updateActiveSpeakersHud();
  }
}

// Update Active Speakers HUD Overlay on Video
function updateActiveSpeakersHud() {
  if (!el.voiceSpeakersHud) return;

  el.voiceSpeakersHud.innerHTML = '';

  if (!state.inVoice && state.voiceUsers.size === 0) {
    return;
  }

  // If local user is in voice, render local speaker pill
  if (state.inVoice) {
    const myPill = document.createElement('div');
    myPill.className = `speaker-pill ${state.isSpeaking ? 'speaking' : ''}`;
    myPill.innerHTML = `
      <span class="speaker-avatar">${state.avatar}</span>
      <span class="speaker-name">${state.isMicMuted ? '🔇 (You)' : (state.isSpeaking ? '🗣️ You' : 'You')}</span>
      <span class="speaker-indicator"></span>
    `;
    el.voiceSpeakersHud.appendChild(myPill);
  }

  // Render remote voice participants
  state.voiceUsers.forEach(u => {
    const pill = document.createElement('div');
    pill.className = `speaker-pill ${u.isSpeaking ? 'speaking' : ''}`;
    pill.innerHTML = `
      <span class="speaker-avatar">${escapeHtml(u.avatar || '🎬')}</span>
      <span class="speaker-name">${u.isMuted ? '🔇 ' : (u.isSpeaking ? '🗣️ ' : '')}${escapeHtml(u.nickname || 'Viewer')}</span>
      <span class="speaker-indicator"></span>
    `;
    el.voiceSpeakersHud.appendChild(pill);
  });
}

// Attach Voice Button Listeners
el.btnJoinVoice.addEventListener('click', joinVoiceChat);
el.btnToggleMic.addEventListener('click', toggleMic);
el.btnToggleDeafen.addEventListener('click', toggleDeafen);
el.btnLeaveVoice.addEventListener('click', leaveVoiceChat);

// ============================================================================
// APP STARTUP
// ============================================================================
window.addEventListener('DOMContentLoaded', () => {
  initProfile();
  initRoomId();
  connectWebSocket();
});
