(function () {
  const lightbox = document.getElementById('previewLightbox');
  const bestScoreInput = document.getElementById('previewBestScore');
  const applyBestButton = document.getElementById('previewApplyBest');
  const resetButton = document.getElementById('previewResetState');
  const stateText = document.getElementById('previewStateText');

  function setStateText(bestScore) {
    stateText.textContent = `best_score = ${bestScore}`;
    bestScoreInput.value = String(bestScore);
  }

  async function syncState() {
    const response = await fetch('/__preview/state');
    const data = await response.json();
    setStateText(Number(data.best_score || 0));
  }

  window.Fancybox = {
    show(items) {
      const item = Array.isArray(items) ? items[0] : null;
      if (!item || !item.src) {
        return;
      }

      const target = document.querySelector(item.src);
      if (!target) {
        return;
      }

      target.hidden = false;
      lightbox.hidden = false;
      document.body.classList.add('preview-lightbox-open');
    },
    close() {
      lightbox.hidden = true;
      document.body.classList.remove('preview-lightbox-open');
    },
  };

  document.addEventListener('click', function (event) {
    if (event.target.closest('[data-close-preview="true"]')) {
      window.Fancybox.close();
    }
  });

  applyBestButton.addEventListener('click', async function () {
    const best = Math.max(0, Number(bestScoreInput.value || 0));
    const response = await fetch(`/__preview/state?best=${encodeURIComponent(best)}`, {
      method: 'POST',
    });
    const data = await response.json();
    setStateText(Number(data.best_score || 0));
  });

  resetButton.addEventListener('click', async function () {
    const response = await fetch('/__preview/reset', {
      method: 'POST',
    });
    const data = await response.json();
    setStateText(Number(data.best_score || 0));
  });

  syncState().catch(function () {
    setStateText(0);
  });
})();
