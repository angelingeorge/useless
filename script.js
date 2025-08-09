/// ---- Basic UI + storage code (keeps monthly counts) ----
const countEl = document.getElementById("count");
const yawnBtn = document.getElementById("yawnBtn");
const uploadBtn = document.getElementById("uploadBtn");
const photoInput = document.getElementById("yawnPhoto");
const startCamBtn = document.getElementById("startCamBtn");
const stopCamBtn = document.getElementById("stopCamBtn");
const statusEl = document.getElementById("status");

const videoElement = document.getElementById("video");
const overlay = document.getElementById("overlay");
const overlayCtx = overlay.getContext("2d");

function getMonthKey() {
  const now = new Date();
  return `yawns_${now.getFullYear()}_${now.getMonth() + 1}`;
}

function loadCount() {
  const key = getMonthKey();
  let count = localStorage.getItem(key);
  count = count ? parseInt(count, 10) : 0;
  countEl.textContent = count;
}

function incrementCount() {
  const key = getMonthKey();
  let count = localStorage.getItem(key);
  count = count ? parseInt(count, 10) : 0;
  count++;
  localStorage.setItem(key, count);
  countEl.textContent = count;
  flashStatus("Yawn recorded! 😴");
}

// manual and upload flows
yawnBtn.addEventListener("click", () => {
  incrementCount();
  showEmojiBurst();
});

uploadBtn.addEventListener("click", () => {
  const file = photoInput.files[0];
  if (!file) {
    alert("Please select a photo first.");
    return;
  }
  incrementCount();
  showEmojiBurst();
  photoInput.value = "";
});

// 🎉 Emoji burst helper
function showEmojiBurst() {
  const emojis = ["🥱", "😴", "🛌", "💤", "🤭"];
  const burstContainer = document.createElement("div");
  burstContainer.style.position = "fixed";
  burstContainer.style.left = "50%";
  burstContainer.style.top = "50%";
  burstContainer.style.transform = "translate(-50%, -50%)";
  burstContainer.style.fontSize = "3rem";
  burstContainer.style.pointerEvents = "none";
  burstContainer.style.zIndex = "9999";

  for (let i = 0; i < 5; i++) {
    const span = document.createElement("span");
    span.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    span.style.display = "inline-block";
    span.style.margin = "0 5px";
    burstContainer.appendChild(span);
  }

  document.body.appendChild(burstContainer);

  setTimeout(() => {
    burstContainer.style.transition = "opacity 0.5s ease-out";
    burstContainer.style.opacity = "0";
    setTimeout(() => burstContainer.remove(), 500);
  }, 1000);
}

// small helper to show temporary messages
let statusTimeout;
function flashStatus(txt, ms = 1500) {
  clearTimeout(statusTimeout);
  statusEl.textContent = `Status: ${txt}`;
  statusTimeout = setTimeout(() => {
    statusEl.textContent = "Status: scanning";
  }, ms);
}

// ---- Yawn detection with MediaPipe FaceMesh ----
let camera = null;
let faceMesh = null;
let yawnFrameCount = 0;
const YAWN_FRAME_THRESHOLD = 8;
const MAR_THRESHOLD = 0.65;

function setupFaceMesh() {
  faceMesh = new FaceMesh({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
  });

  faceMesh.setOptions({
    maxNumFaces: 1,
    refineLandmarks: true,
    minDetectionConfidence: 0.6,
    minTrackingConfidence: 0.6
  });

  faceMesh.onResults(onResults);
}

function startCameraScanner() {
  if (!faceMesh) setupFaceMesh();

  overlay.width = 320;
  overlay.height = 240;
  videoElement.width = 320;
  videoElement.height = 240;

  camera = new Camera(videoElement, {
    onFrame: async () => {
      await faceMesh.send({image: videoElement});
    },
    width: 320,
    height: 240
  });
  camera.start();
  statusEl.textContent = "Status: scanning";
  startCamBtn.disabled = true;
  stopCamBtn.disabled = false;
}

function stopCameraScanner() {
  if (camera) {
    camera.stop();
    camera = null;
  }
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  statusEl.textContent = "Status: stopped";
  startCamBtn.disabled = false;
  stopCamBtn.disabled = true;
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx*dx + dy*dy);
}

function onResults(results) {
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);

  if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
    yawnFrameCount = 0;
    return;
  }

  const landmarks = results.multiFaceLandmarks[0];
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const mouthTop = landmarks[13];
  const mouthBottom = landmarks[14];

  if (!leftEye || !rightEye || !mouthTop || !mouthBottom) {
    return;
  }

  const faceWidth = distance(leftEye, rightEye);
  const mouthOpen = distance(mouthTop, mouthBottom);
  const mar = mouthOpen / faceWidth;

  overlayCtx.strokeStyle = "rgba(255,255,255,0.8)";
  overlayCtx.lineWidth = 1.5;
  overlayCtx.beginPath();
  overlayCtx.arc(mouthTop.x * overlay.width, mouthTop.y * overlay.height, 3, 0, Math.PI*2);
  overlayCtx.stroke();
  overlayCtx.beginPath();
  overlayCtx.arc(mouthBottom.x * overlay.width, mouthBottom.y * overlay.height, 3, 0, Math.PI*2);
  overlayCtx.stroke();

  overlayCtx.fillStyle = "white";
  overlayCtx.font = "12px Arial";
  overlayCtx.fillText(`MAR: ${mar.toFixed(2)}`, 8, 14);

  if (mar > MAR_THRESHOLD) {
    yawnFrameCount++;
    overlayCtx.fillText(`Frames: ${yawnFrameCount}`, 8, 30);
    if (yawnFrameCount === YAWN_FRAME_THRESHOLD) {
      incrementCount();
      showEmojiBurst(); // 🎉 Added for automatic detection too
      overlayCtx.fillStyle = "rgba(255, 235, 59, 0.3)";
      overlayCtx.fillRect(0, 0, overlay.width, overlay.height);
      flashStatus("Yawn detected!");
    }
  } else {
    if (yawnFrameCount > 0) {
      yawnFrameCount = Math.max(0, yawnFrameCount - 1);
    }
  }
}

startCamBtn.addEventListener("click", async () => {
  try {
    await startCameraScanner();
  } catch (err) {
    console.error(err);
    alert("Could not start camera. Make sure you gave permission and are on HTTPS or localhost.");
  }
});

stopCamBtn.addEventListener("click", () => {
  stopCameraScanner();
});

window.onload = loadCount;