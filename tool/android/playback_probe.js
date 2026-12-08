// Paste in DevTools for the frame that owns the video, then call startPlaybackProbe(video).
function startPlaybackProbe(video, durationMs = 60000) {
  if (!video || video.tagName !== 'VIDEO') throw new Error('Select the frame containing the video first.');
  if (!Number.isFinite(durationMs) || durationMs < 1000 || durationMs > 1800000) throw new Error('Duration must be 1–1800 seconds.');
  const started = performance.now();
  const baseline = video.getVideoPlaybackQuality?.();
  let waitingAt = !video.paused && video.readyState < 3 ? started : null;
  let waitingMs = 0, waitingEvents = 0, stalledEvents = 0, timer, result;
  const finishWait = () => {
    if (waitingAt !== null) waitingMs += performance.now() - waitingAt;
    waitingAt = null;
  };
  const waiting = () => { waitingEvents++; if (waitingAt === null) waitingAt = performance.now(); };
  const stalled = () => { stalledEvents++; };
  const listeners = {waiting, stalled, playing: finishWait, pause: finishWait, ended: finishWait};
  for (const [event, callback] of Object.entries(listeners)) video.addEventListener(event, callback);
  const stop = () => {
    if (result) return result;
    clearTimeout(timer);
    finishWait();
    for (const [event, callback] of Object.entries(listeners)) video.removeEventListener(event, callback);
    window.removeEventListener('pagehide', stop);
    const quality = video.getVideoPlaybackQuality?.();
    const delta = key => quality && baseline && quality[key] >= baseline[key] ? quality[key] - baseline[key] : null;
    result = {elapsedMs: Math.round(performance.now() - started), totalFrames: delta('totalVideoFrames'),
      droppedFrames: delta('droppedVideoFrames'), waitingMs: Math.round(waitingMs), waitingEvents, stalledEvents,
      width: video.videoWidth, height: video.videoHeight, readyState: video.readyState};
    console.log('[TV playback]', result);
    return result;
  };
  window.addEventListener('pagehide', stop, {once: true});
  timer = setTimeout(stop, durationMs);
  return {stop};
}
