// One owner for the video element, including while permission or model loading is pending.
export function createCapture(video, { load, reset, started, stopped, starting }, mediaDevices = navigator.mediaDevices) {
  let current = null;
  let disposed = false;

  function release() {
    const session = current;
    current = null;
    if (!session) return;
    const { stream, url, onEnd } = session;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.removeEventListener('ended', onEnd);
        track.stop();
      }
      video.srcObject = null;
    }
    if (url) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
  }

  function stop(message) {
    if (disposed) return;
    release();
    reset();
    stopped(message);
  }

  async function start(kind, file) {
    if (disposed) return;
    release();
    reset();
    const session = current = {
      onEnd() {
        if (current === session) stop('Camera disconnected. Start the camera again to reconnect.');
      }
    };
    starting(kind);
    try {
      video.muted = true;
      video.playsInline = true;
      video.loop = kind === 'video';
      if (kind === 'cam') {
        if (!mediaDevices?.getUserMedia) throw new DOMException('Camera unavailable', 'SecurityError');
        const stream = await mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: 960, height: 720 }, audio: false
        });
        // Permission can arrive after a stop, a different source, or unmount.
        if (session !== current) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        session.stream = stream;
        const [track] = stream.getVideoTracks();
        if (!track || track.readyState === 'ended') return session.onEnd();
        track.addEventListener('ended', session.onEnd);
        video.srcObject = stream;
      } else {
        session.url = URL.createObjectURL(file);
        video.src = session.url;
      }
      await video.play();
      if (session !== current) return;
      await load();
      if (session === current) started(kind);
    } catch (error) {
      if (session !== current) return;
      const blocked = kind === 'cam' && ['NotAllowedError', 'SecurityError'].includes(error?.name);
      stop(blocked
        ? 'The camera is blocked. Allow camera access on HTTPS or localhost, then try again.'
        : 'Could not start tracking (' + (error?.message || error) + '). Check your connection and try again.');
    }
  }

  return {
    startCamera: () => start('cam'),
    useVideoFile: file => start('video', file),
    stopTracking: () => stop(current?.url ? 'Video stopped.' : 'Camera off.'),
    dispose() { disposed = true; release(); }
  };
}
