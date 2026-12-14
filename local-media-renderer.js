(() => {
  const el = id => document.getElementById(id);
  const zone = el('localMediaDropZone');
  const status = el('localMediaStatus');
  let busy = false;
  let selecting = false;
  function render(state) {
    busy = ['preparing', 'transcribing'].includes(state.status);
    zone.disabled = busy;
    el('localMediaStart').disabled = busy || !state.name;
    el('localMediaCancel').disabled = !busy;
    el('localMediaFile').textContent = state.name ? `${state.name} · ${(state.size / 1024 / 1024).toFixed(2)} MB` : '';
    status.textContent = state.message || '';
    const progress = el('localMediaProgress');
    progress.hidden = !busy;
    if (Number.isFinite(state.progress)) progress.value = state.progress;
    else progress.removeAttribute('value');
    el('localMediaText').textContent = state.text || '暂无转写文字。';
    for (const id of ['localMediaCopy', 'localMediaTxt', 'localMediaWord']) el(id).disabled = busy || !state.text;
    const segments = state.segments || [];
    el('localMediaSegments').hidden = !segments.length;
    const time = seconds => {
      const value = Math.max(0, Math.floor(Number(seconds) || 0));
      return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
    };
    el('localMediaSegmentText').textContent = segments.map(s => `[${time(s.start)} – ${time(s.end)}] ${s.text}`).join('\n');
  }
  async function run(action, onSuccess) {
    try {
      const result = await action();
      if (!result.success) throw new Error(result.error?.message || '操作失败。');
      if (result.state) render(result.state);
      if (!result.cancelled && onSuccess) onSuccess(result);
    } catch (error) { status.textContent = error.message; }
  }
  async function select(filePath) {
    if (busy || selecting) return;
    selecting = true;
    try { await run(() => window.insightHub.selectLocalMedia(filePath)); }
    finally { selecting = false; }
  }
  zone.addEventListener('click', () => select());
  for (const eventName of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    zone.addEventListener(eventName, event => {
      event.preventDefault();
      event.stopPropagation();
      zone.classList.toggle('drag-over', !busy && ['dragenter', 'dragover'].includes(eventName));
    });
  }
  zone.addEventListener('drop', event => {
    if (busy) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length !== 1) { status.textContent = '请一次拖入一个视频或音频文件。'; return; }
    try { void select(window.insightHub.localMediaPath(files[0])); }
    catch (error) { status.textContent = error.message; }
  });
  // Prevent dropped files outside the drop zone from navigating the Electron page.
  window.addEventListener('dragover', event => event.preventDefault());
  window.addEventListener('drop', event => event.preventDefault());
  el('localMediaStart').addEventListener('click', () => run(() => window.insightHub.startLocalMedia()));
  el('localMediaCancel').addEventListener('click', () => run(() => window.insightHub.cancelLocalMedia()));
  for (const [id, format] of [['localMediaCopy', 'copy'], ['localMediaTxt', 'txt'], ['localMediaWord', 'docx']]) {
    el(id).addEventListener('click', () => run(() => window.insightHub.exportLocalMedia(format), result => {
      status.textContent = format === 'copy' ? '已复制全文。' : `已导出：${result.filePath}`;
    }));
  }
  window.insightHub.onLocalMediaUpdate(render);
  void run(() => window.insightHub.getLocalMediaState());
})();
