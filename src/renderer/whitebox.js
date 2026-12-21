// Shared entry for the library player and the Lab. Load WebGL only on demand.
(() => {
  let active = false;
  window.openWhitebox = async function (S, tr, item = null, time = 0, montage = false) {
    if (active) return;
    active = true;
    const { h, api } = S;
    const note = h('small', { class: 'muted', role: 'status' }, item
      ? tr('正在读取场景与机位…', 'Reading scenes and cameras…')
      : tr('先在本机分析。发送抽帧前会单独确认。', 'Analysis starts locally. Sharing frames requires your approval.'));
    const cancel = h('button', { class: 'small' }, tr('取消', 'Cancel'));
    const progress = h('progress', { max: 1 });
    const box = h('dialog', { class: 'wb-loader' },
      h('b', {}, tr('重建导演台', 'Reconstruction Agent')), note, progress, cancel);
    const release = () => {
      active = false;
      api['recon:close']().catch(() => {});
    };
    let cancelled = false;
    const stop = () => {
      cancelled = true;
      cancel.disabled = true;
      note.textContent = tr('正在取消…', 'Cancelling…');
      api['recon:close']().catch(() => {});
    };
    cancel.onclick = stop;
    box.oncancel = (e) => { e.preventDefault(); stop(); };
    document.body.append(box);
    box.showModal();
    const off = api.onEvent((e) => {
      if (cancelled || e.type !== 'reconstruction') return;
      const p = e.progress;
      note.textContent = p?.stage === 'actors'
        ? tr('正在本机估算人物走位…', 'Estimating actor movement locally…')
        : p?.stage === 'vision-frames'
        ? tr('正在本机提取分镜画面…', 'Sampling frames on this device…')
        : p?.batch
        ? (p.stage === 'vision-repair'
          ? tr('正在复核轨迹', 'Rechecking tracks')
          : tr('正在识别人物、道具和布景', 'Recognising people, props and scenery'))
          + ' · ' + p.batch + '/' + p.batches
        : tr('正在分析镜头、运动和空间…', 'Analysing shots, movement and space…');
      if (Number.isFinite(p?.progress)) progress.value = p.progress;
      else if (p?.total > 0 && Number.isFinite(p.done)) progress.value = p.done / p.total;
    });
    let opened = false;
    try {
      const data = await api['recon:open'](item?.name, tr('zh', 'en'));
      if (!data || cancelled) return;
      const { openReconstruction } = await import('./reconstruction.mjs');
      if (cancelled) return;
      // In the film catalogue the original is a montage. Only the corresponding
      // 10 s excerpt has a 3D reconstruction. Comparison tracks start at zero.
      const at = montage ? time - (data.montageOffset ?? data.videoOffset) : time;
      const startTime = at >= 0 && at < data.program.duration ? at : 0;
      if (item) {
        data.program.title = item.title || data.program.title;
        for (const scene of data.program.scenes) {
          if (/^Scene \d+$/.test(scene.name)) scene.name = scene.name.replace('Scene', tr('场次', 'Scene'));
          for (const shot of scene.shots) shot.name = shot.name.replace(/^Shot /, tr('镜头 ', 'Shot '));
        }
      }
      for (const media of document.querySelectorAll('#view video')) media.pause();
      box.close();
      await openReconstruction({ ...data, tr, startTime, onClose: release });
      opened = true;
    } finally {
      off();
      box.remove();
      if (!opened) release();
    }
  };
})();
