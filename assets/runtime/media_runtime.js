(() => {
  if (window.__mvMedia) return window.__mvMedia.snapshot();
  const style = document.createElement('style');
  style.textContent = `html.mv-media-pip,html.mv-media-pip body{overflow:hidden!important;background:#000!important}
    html.mv-media-pip body *{visibility:hidden!important;transform:none!important}
    html.mv-media-pip video{visibility:visible!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;object-fit:contain!important;z-index:2147483647!important}`;
  style.textContent += `
    .mv-media-artwork{display:none!important}
    html.mv-media-pip .mv-media-artwork:not([hidden]){display:block!important;visibility:visible!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;object-fit:contain!important;background:#000!important;z-index:2147483647!important}`;
  document.documentElement.appendChild(style);
  let selected;
  let pipDimensions;
  let pipActive = false;
  let artworkImage;
  function visual(el) {
    const hasFrames = el?.videoWidth > 0 && el?.videoHeight > 0;
    const cover = !hasFrames && location.hostname === 'music.youtube.com'
      ? document.querySelector('ytmusic-player #song-image img') : null;
    if (pipActive && cover?.currentSrc && !artworkImage) {
      artworkImage = document.createElement('img');
      artworkImage.className = 'mv-media-artwork';
      artworkImage.alt = '';
      document.documentElement.appendChild(artworkImage);
    }
    if (artworkImage) {
      artworkImage.hidden = !pipActive || !cover?.currentSrc;
      if (cover?.currentSrc && artworkImage.src !== cover.currentSrc) artworkImage.src = cover.currentSrc;
    }
    return hasFrames ? el.videoWidth / el.videoHeight
      : cover?.naturalWidth > 0 && cover?.naturalHeight > 0 ? cover.naturalWidth / cover.naturalHeight : 16 / 9;
  }
  function media() {
    if (selected?.isConnected && !selected.ended && !selected.paused) return selected;
    const items = [...document.querySelectorAll('video,audio')];
    selected = items.find(el => !el.paused && !el.ended) || items.find(el => el.readyState > 0);
    return selected;
  }
  function skipButton(action) {
    const selectors = action === 'next'
      ? ['ytmusic-player-bar .next-button', '.ytp-next-button', 'button.player-middle-controls-prev-next-button[aria-label="Next video"]']
      : ['ytmusic-player-bar .previous-button', '.ytp-prev-button', 'button.player-middle-controls-prev-next-button[aria-label="Previous video"]'];
    return selectors.map(selector => document.querySelector(selector))
      .find(button => button && !button.disabled && button.getAttribute('aria-disabled') !== 'true');
  }
  window.__mvMedia = {
    snapshot() {
      const el = media();
      const metadata = navigator.mediaSession?.metadata;
      const youtube = location.hostname === 'youtube.com' || location.hostname.endsWith('.youtube.com');
      const music = location.hostname === 'music.youtube.com';
      const data = youtube ? document.querySelector('#movie_player')?.getVideoData?.() : null;
      const title = music ? document.querySelector('ytmusic-player-bar .title')?.textContent?.trim() : '';
      const artist = music ? document.querySelector('ytmusic-player-bar .byline')?.textContent?.trim() : '';
      const cover = music ? document.querySelector('ytmusic-player #song-image img')?.currentSrc : '';
      const thumbnail = /^[\w-]{11}$/.test(data?.video_id || '')
        ? `https://i.ytimg.com/vi/${data.video_id}/hqdefault.jpg` : '';
      return {
        available: !!el,
        playing: !!el && !el.paused && !el.ended,
        aspectRatio: visual(el),
        video: el?.tagName === 'VIDEO',
        next: !!skipButton('next'),
        previous: !!skipButton('previous'),
        title: String(title || metadata?.title || data?.title || document.title || 'Movie.exe').slice(0, 200),
        artist: String(artist || metadata?.artist || data?.author || '').slice(0, 200),
        artwork: String(cover || metadata?.artwork?.[0]?.src || thumbnail || '').slice(0, 2048),
        position: Number.isFinite(el?.currentTime) ? el.currentTime : 0,
        duration: Number.isFinite(el?.duration) ? el.duration : 0,
      };
    },
    command(action) {
      const el = media();
      if (action === 'pause' || action === 'stop') {
        for (const item of document.querySelectorAll('video,audio')) item.pause();
      } else if (action === 'play') {
        if (el) el.play().catch(() => {});
      } else if (action === 'next' || action === 'previous') {
        skipButton(action)?.click();
      }
    },
    pip(active) {
      pipActive = active;
      visual(media());
      document.documentElement.classList.toggle('mv-media-pip', active);
      // shortcut: YouTube infers browser PiP from window size; revisit if its detection changes.
      if (location.hostname === 'youtube.com' || location.hostname.endsWith('.youtube.com')) {
        if (active && !pipDimensions) {
          pipDimensions = ['outerWidth', 'outerHeight'].map(key => Object.getOwnPropertyDescriptor(window, key));
          Object.defineProperty(window, 'outerWidth', {configurable: true, get: () => screen.width});
          Object.defineProperty(window, 'outerHeight', {configurable: true, get: () => screen.height});
        } else if (!active && pipDimensions) {
          ['outerWidth', 'outerHeight'].forEach((key, index) => {
            if (pipDimensions[index]) Object.defineProperty(window, key, pipDimensions[index]);
            else delete window[key];
          });
          pipDimensions = undefined;
        }
        window.dispatchEvent(new Event('resize'));
      }
    },
  };
  return window.__mvMedia.snapshot();
})();
