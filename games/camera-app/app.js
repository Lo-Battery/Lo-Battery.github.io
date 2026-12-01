(() => {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("capture-canvas");
  const shutterBtn = document.getElementById("shutter-btn");
  const switchCameraBtn = document.getElementById("switch-camera-btn");
  const retakeBtn = document.getElementById("retake-btn");
  const saveBtn = document.getElementById("save-btn");
  const retryBtn = document.getElementById("retry-btn");

  const liveControls = document.getElementById("live-controls");
  const frozenControls = document.getElementById("frozen-controls");
  const frozenBadge = document.getElementById("frozen-badge");
  const statusOverlay = document.getElementById("status-overlay");
  const statusMessage = document.getElementById("status-message");
  const shutterFlash = document.getElementById("shutter-flash");
  const toast = document.getElementById("toast");

  let currentStream = null;
  let facingMode = "environment";
  let isFrozen = false;
  let toastTimer = null;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.remove("hidden");
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toast.classList.add("hidden");
    }, 2200);
  }

  function showStatus(message, showRetry = false) {
    statusMessage.textContent = message;
    statusOverlay.classList.remove("hidden");
    retryBtn.classList.toggle("hidden", !showRetry);
  }

  function hideStatus() {
    statusOverlay.classList.add("hidden");
  }

  function stopStream() {
    if (currentStream) {
      for (const track of currentStream.getTracks()) {
        track.stop();
      }
      currentStream = null;
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      shutterBtn.disabled = true;
      showStatus(
        "この環境ではカメラAPIが利用できません。HTTPSまたはlocalhostで開いてください。",
        false
      );
      return;
    }

    stopStream();
    shutterBtn.disabled = true;
    showStatus("カメラを起動しています...", false);

    try {
      const constraints = {
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      };

      currentStream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = currentStream;
      await video.play();

      hideStatus();
      shutterBtn.disabled = false;
    } catch (err) {
      console.error("Camera error:", err);
      shutterBtn.disabled = true;

      let msg = "カメラを起動できませんでした。";
      if (err && err.name === "NotAllowedError") {
        msg = "カメラへのアクセスが拒否されました。ブラウザの設定からカメラを許可してください。";
      } else if (err && err.name === "NotFoundError") {
        msg = "利用可能なカメラが見つかりませんでした。";
      }
      showStatus(msg, true);
    }
  }

  function triggerFlash() {
    shutterFlash.classList.add("active");
    requestAnimationFrame(() => {
      setTimeout(() => {
        shutterFlash.classList.remove("active");
      }, 40);
    });
  }

  function freezeFrame() {
    if (isFrozen || !currentStream || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    triggerFlash();

    isFrozen = true;
    video.classList.add("hidden");
    canvas.classList.remove("hidden");
    frozenBadge.classList.remove("hidden");

    liveControls.classList.add("hidden");
    frozenControls.classList.remove("hidden");
  }

  function unfreezeFrame() {
    if (!isFrozen) {
      return;
    }

    isFrozen = false;
    canvas.classList.add("hidden");
    video.classList.remove("hidden");
    frozenBadge.classList.add("hidden");

    frozenControls.classList.add("hidden");
    liveControls.classList.remove("hidden");
  }

  function formatTimestamp(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      date.getFullYear() +
      pad(date.getMonth() + 1) +
      pad(date.getDate()) +
      "_" +
      pad(date.getHours()) +
      pad(date.getMinutes()) +
      pad(date.getSeconds())
    );
  }

  function saveCapturedImage() {
    if (!isFrozen || canvas.width === 0 || canvas.height === 0) {
      return;
    }

    const filename = `photo_${formatTimestamp(new Date())}.png`;

    canvas.toBlob((blob) => {
      if (!blob) {
        showToast("画像の保存に失敗しました");
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("画像を保存しました");
    }, "image/png");
  }

  shutterBtn.addEventListener("click", freezeFrame);
  retakeBtn.addEventListener("click", unfreezeFrame);
  saveBtn.addEventListener("click", saveCapturedImage);
  retryBtn.addEventListener("click", startCamera);

  switchCameraBtn.addEventListener("click", () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    startCamera();
  });

  window.addEventListener("beforeunload", stopStream);

  startCamera();
})();
