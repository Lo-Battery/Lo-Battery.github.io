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

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveImage(mimeType, ext, label) {
    if (!isFrozen || canvas.width === 0 || canvas.height === 0) {
      return;
    }

    const filename = `photo_${formatTimestamp(new Date())}.${ext}`;
    const quality = mimeType === "image/jpeg" ? 0.92 : undefined;

    canvas.toBlob((blob) => {
      if (!blob) {
        showToast("画像の保存に失敗しました");
        return;
      }
      triggerDownload(blob, filename);
      showToast(`${label}で保存しました`);
    }, mimeType, quality);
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

    canvas.toBlob(async (jpegBlob) => {
      if (!jpegBlob) {
        showToast("PDFの保存に失敗しました");
        return;
      }
      const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
      const pdfBytes = buildPdfFromJpeg(jpegBytes, canvas.width, canvas.height);
      const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });
      triggerDownload(pdfBlob, filename);
      showToast("PDFで保存しました");
    }, "image/jpeg", 0.92);
  }

  shutterBtn.addEventListener("click", freezeFrame);
  retakeBtn.addEventListener("click", unfreezeFrame);
  saveJpegBtn.addEventListener("click", () => saveImage("image/jpeg", "jpg", "JPEG"));
  savePdfBtn.addEventListener("click", savePdf);
  savePngBtn.addEventListener("click", () => saveImage("image/png", "png", "PNG"));
  retryBtn.addEventListener("click", startCamera);

  switchCameraBtn.addEventListener("click", () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    startCamera();
  });

  window.addEventListener("beforeunload", stopStream);

  startCamera();
})();
