(() => {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("capture-canvas");
  const shutterBtn = document.getElementById("shutter-btn");
  const switchCameraBtn = document.getElementById("switch-camera-btn");
  const retakeBtn = document.getElementById("retake-btn");
  const saveJpegBtn = document.getElementById("save-jpeg-btn");
  const savePdfBtn = document.getElementById("save-pdf-btn");
  const savePngBtn = document.getElementById("save-png-btn");
  const retryBtn = document.getElementById("retry-btn");
  const demoBtn = document.getElementById("demo-btn");
  const imageFileInput = document.getElementById("image-file-input");

  const liveControls = document.getElementById("live-controls");
  const frozenControls = document.getElementById("frozen-controls");
  const frozenBadge = document.getElementById("frozen-badge");
  const statusOverlay = document.getElementById("status-overlay");
  const statusMessage = document.getElementById("status-message");
  const statusActions = document.getElementById("status-actions");
  const disclaimerOverlay = document.getElementById("disclaimer-overlay");
  const disclaimerAcceptBtn = document.getElementById("disclaimer-accept-btn");
  const zoomControls = document.getElementById("zoom-controls");
  const zoomSlider = document.getElementById("zoom-slider");
  const zoomValue = document.getElementById("zoom-value");
  const zoomChips = Array.from(document.querySelectorAll(".zoom-chip"));
  const viewfinder = document.querySelector(".viewfinder");
  const shutterFlash = document.getElementById("shutter-flash");
  const toast = document.getElementById("toast");

  let currentStream = null;
  let facingMode = "environment";
  let isFrozen = false;
  let toastTimer = null;
  let demoRafId = null;
  let zoomLevel = 1;
  let pinchStartDistance = 0;
  let pinchStartZoom = 1;

  // Safari / iOS 向け属性をJS側でも確実に設定
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.playsInline = true;
  video.muted = true;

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

  function clampZoom(value) {
    return Math.min(5, Math.max(1, Math.round(value * 10) / 10));
  }

  function setZoom(nextZoom) {
    zoomLevel = clampZoom(nextZoom);
    video.style.transform = `scale(${zoomLevel})`;
    zoomSlider.value = String(zoomLevel);
    zoomValue.textContent = `${zoomLevel.toFixed(1)}x`;

    for (const chip of zoomChips) {
      const target = Number(chip.dataset.zoom);
      chip.classList.toggle("active", Math.abs(zoomLevel - target) < 0.05);
    }
  }

  function showStatus(message, showActions = false) {
    statusMessage.textContent = message;
    statusOverlay.classList.remove("hidden");
    statusActions.classList.toggle("hidden", !showActions);
    zoomControls.classList.add("hidden");
  }

  function hideStatus() {
    statusOverlay.classList.add("hidden");
    if (!isFrozen) {
      zoomControls.classList.remove("hidden");
    }
  }

  function stopStream() {
    if (demoRafId !== null) {
      cancelAnimationFrame(demoRafId);
      demoRafId = null;
    }
    if (currentStream) {
      for (const track of currentStream.getTracks()) {
        track.stop();
      }
      currentStream = null;
    }
  }

  async function acquireCameraStream() {
    const candidates = [
      {
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      },
      {
        audio: false,
        video: { facingMode: { ideal: facingMode } }
      },
      {
        audio: false,
        video: true
      }
    ];

    let lastErr = null;
    for (const constraints of candidates) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        lastErr = err;
        if (err && (err.name === "NotAllowedError" || err.name === "NotFoundError")) {
          throw err;
        }
      }
    }
    throw lastErr;
  }

  function waitForVideoReady(videoEl) {
    if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const onReady = () => {
        if (videoEl.videoWidth > 0) {
          videoEl.removeEventListener("loadedmetadata", onReady);
          videoEl.removeEventListener("canplay", onReady);
          resolve();
        }
      };
      videoEl.addEventListener("loadedmetadata", onReady);
      videoEl.addEventListener("canplay", onReady);
      setTimeout(resolve, 1500);
    });
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      shutterBtn.disabled = true;
      showStatus(
        "この環境ではカメラAPIが利用できません。HTTPSまたはlocalhostで開いてください。",
        true
      );
      return;
    }

    stopStream();
    shutterBtn.disabled = true;
    showStatus("カメラを起動しています...", false);

    try {
      currentStream = await acquireCameraStream();
      video.srcObject = currentStream;
      await video.play();
      await waitForVideoReady(video);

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

  function startDemoStream() {
    stopStream();
    const demoCanvas = document.createElement("canvas");
    demoCanvas.width = 1280;
    demoCanvas.height = 720;
    const dctx = demoCanvas.getContext("2d");

    const startTime = performance.now();
    function renderDemo(now) {
      const t = (now - startTime) * 0.001;
      const w = demoCanvas.width;
      const h = demoCanvas.height;

      const sky = dctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#0f172a");
      sky.addColorStop(0.55, "#1d4ed8");
      sky.addColorStop(1, "#f97316");
      dctx.fillStyle = sky;
      dctx.fillRect(0, 0, w, h);

      // 動く太陽
      const sunX = w * 0.5 + Math.cos(t * 0.6) * 260;
      const sunY = h * 0.36 + Math.sin(t * 0.6) * 70;
      dctx.beginPath();
      dctx.arc(sunX, sunY, 56, 0, Math.PI * 2);
      dctx.fillStyle = "rgba(254, 240, 138, 0.92)";
      dctx.fill();

      // 山のシルエット
      dctx.fillStyle = "#0b1220";
      dctx.beginPath();
      dctx.moveTo(0, h);
      dctx.lineTo(0, h * 0.72);
      dctx.lineTo(w * 0.28, h * 0.52);
      dctx.lineTo(w * 0.56, h * 0.7);
      dctx.lineTo(w * 0.82, h * 0.48);
      dctx.lineTo(w, h * 0.66);
      dctx.lineTo(w, h);
      dctx.closePath();
      dctx.fill();

      // ライブ時刻表示（固定されることが分かりやすい）
      const nowDate = new Date();
      const timeStr = nowDate.toLocaleTimeString("ja-JP", { hour12: false }) +
        "." + String(nowDate.getMilliseconds()).padStart(3, "0");
      dctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      dctx.font = "bold 36px monospace";
      dctx.fillText(`DEMO CAMERA  ${timeStr}`, 44, 68);

      demoRafId = requestAnimationFrame(renderDemo);
    }

    // Safari対策: captureStream前に1フレーム描画しておく
    renderDemo(performance.now());

    if (typeof demoCanvas.captureStream !== "function") {
      showStatus("このブラウザはデモストリームに未対応です。「画像を開く」をお試しください。", true);
      return;
    }

    currentStream = demoCanvas.captureStream(30);
    video.srcObject = currentStream;
    video.play().then(() => {
      hideStatus();
      shutterBtn.disabled = false;
      showToast("デモ映像を起動しました");
    }).catch(() => {
      showStatus("デモ映像の起動に失敗しました。", true);
    });
  }

  function loadImageFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      stopStream();
      canvas.width = img.naturalWidth || 1280;
      canvas.height = img.naturalHeight || 720;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      isFrozen = true;
      hideStatus();
      video.classList.add("hidden");
      canvas.classList.remove("hidden");
      frozenBadge.classList.remove("hidden");
      liveControls.classList.add("hidden");
      frozenControls.classList.remove("hidden");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast("画像の読み込みに失敗しました");
    };
    img.src = url;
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

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const sw = vw / zoomLevel;
    const sh = vh / zoomLevel;
    const sx = (vw - sw) / 2;
    const sy = (vh - sh) / 2;

    canvas.width = vw;
    canvas.height = vh;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    triggerFlash();

    isFrozen = true;
    video.classList.add("hidden");
    canvas.classList.remove("hidden");
    frozenBadge.classList.remove("hidden");
    zoomControls.classList.add("hidden");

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

    if (!currentStream) {
      startCamera();
    } else {
      zoomControls.classList.remove("hidden");
    }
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

  function dataUrlToUint8Array(dataUrl) {
    const base64 = dataUrl.split(",")[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function isAppleMobile() {
    const ua = navigator.userAgent || "";
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isIPadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
    return isIOS || isIPadOS;
  }

  async function triggerDownload(blob, filename, mimeType) {
    // iPhone / iPad では共有シート経由が「写真に保存」「ファイルに保存」で最も確実
    if (isAppleMobile() && typeof File === "function" && navigator.share && navigator.canShare) {
      try {
        const file = new File([blob], filename, { type: mimeType });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          return true;
        }
      } catch (err) {
        if (err && err.name === "AbortError") {
          return false;
        }
        console.warn("Share fallback to anchor download:", err);
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }

  function saveImage(mimeType, ext, label) {
    if (!isFrozen || canvas.width === 0 || canvas.height === 0) {
      return;
    }

    const filename = `photo_${formatTimestamp(new Date())}.${ext}`;
    const quality = mimeType === "image/jpeg" ? 0.92 : undefined;

    try {
      // Safari対策: クリックイベント内の同期処理でBlob生成・保存を実行する
      const dataUrl = canvas.toDataURL(mimeType, quality);
      const bytes = dataUrlToUint8Array(dataUrl);
      const blob = new Blob([bytes], { type: mimeType });
      Promise.resolve(triggerDownload(blob, filename, mimeType)).then((saved) => {
        if (saved) {
          showToast(`${label}で保存しました`);
        }
      });
    } catch (err) {
      console.error("Save image error:", err);
      showToast("画像の保存に失敗しました");
    }
  }

  function buildPdfFromJpeg(jpegBytes, width, height) {
    const encoder = new TextEncoder();
    const chunks = [];
    let totalLength = 0;

    function pushBytes(bytes) {
      chunks.push(bytes);
      totalLength += bytes.length;
    }

    function pushText(str) {
      pushBytes(encoder.encode(str));
    }

    // PDF header + binary marker
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xff, 0xff, 0xff, 0xff, 0x0a]));

    const offsets = [];

    offsets.push(totalLength);
    pushText("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    offsets.push(totalLength);
    pushText("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

    offsets.push(totalLength);
    pushText(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
    );

    offsets.push(totalLength);
    pushText(
      `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushText("\nendstream\nendobj\n");

    const contentStream = `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets.push(totalLength);
    pushText(
      `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
    );

    const xrefOffset = totalLength;
    let xref = `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) {
      xref += `${String(off).padStart(10, "0")} 00000 n \n`;
    }
    pushText(xref);
    pushText(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    const pdfBytes = new Uint8Array(totalLength);
    let pos = 0;
    for (const chunk of chunks) {
      pdfBytes.set(chunk, pos);
      pos += chunk.length;
    }
    return pdfBytes;
  }

  function savePdf() {
    if (!isFrozen || canvas.width === 0 || canvas.height === 0) {
      return;
    }

    const filename = `photo_${formatTimestamp(new Date())}.pdf`;

    try {
      // Safari対策: ユーザージェスチャを維持するため同期的にJPEG生成・ダウンロード実行
      const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.92);
      const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
      const pdfBytes = buildPdfFromJpeg(jpegBytes, canvas.width, canvas.height);
      const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });
      Promise.resolve(triggerDownload(pdfBlob, filename, "application/pdf")).then((saved) => {
        if (saved) {
          showToast("PDFで保存しました");
        }
      });
    } catch (err) {
      console.error("Save PDF error:", err);
      showToast("PDFの保存に失敗しました");
    }
  }

  shutterBtn.addEventListener("click", freezeFrame);
  retakeBtn.addEventListener("click", unfreezeFrame);
  saveJpegBtn.addEventListener("click", () => saveImage("image/jpeg", "jpg", "JPEG"));
  savePdfBtn.addEventListener("click", savePdf);
  savePngBtn.addEventListener("click", () => saveImage("image/png", "png", "PNG"));
  retryBtn.addEventListener("click", startCamera);
  demoBtn.addEventListener("click", startDemoStream);
  imageFileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    loadImageFile(file);
    e.target.value = "";
  });

  switchCameraBtn.addEventListener("click", () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    setZoom(1);
    startCamera();
  });

  zoomSlider.addEventListener("input", (e) => {
    setZoom(Number(e.target.value));
  });

  for (const chip of zoomChips) {
    chip.addEventListener("click", () => {
      setZoom(Number(chip.dataset.zoom));
    });
  }

  viewfinder.addEventListener(
    "wheel",
    (e) => {
      if (isFrozen || !currentStream) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.2 : -0.2;
      setZoom(zoomLevel + delta);
    },
    { passive: false }
  );

  function getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  viewfinder.addEventListener(
    "touchstart",
    (e) => {
      if (isFrozen || !currentStream || e.touches.length !== 2) return;
      pinchStartDistance = getTouchDistance(e.touches);
      pinchStartZoom = zoomLevel;
    },
    { passive: true }
  );

  viewfinder.addEventListener(
    "touchmove",
    (e) => {
      if (isFrozen || !currentStream || e.touches.length !== 2 || pinchStartDistance <= 0) return;
      e.preventDefault();
      const dist = getTouchDistance(e.touches);
      setZoom(pinchStartZoom * (dist / pinchStartDistance));
    },
    { passive: false }
  );

  viewfinder.addEventListener("touchend", () => {
    pinchStartDistance = 0;
  });

  setZoom(1);

  window.addEventListener("beforeunload", stopStream);

  shutterBtn.disabled = true;
  disclaimerAcceptBtn.addEventListener("click", () => {
    disclaimerOverlay.classList.add("hidden");
    startCamera();
  });
})();
