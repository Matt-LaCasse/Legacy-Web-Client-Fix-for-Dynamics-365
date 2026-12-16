const debugBox = document.getElementById('debug');

chrome.storage.local.get({ debug: false }).then(({ debug }) => {
  debugBox.checked = !!debug;
});
debugBox.addEventListener('change', () => chrome.storage.local.set({ debug: debugBox.checked }));
