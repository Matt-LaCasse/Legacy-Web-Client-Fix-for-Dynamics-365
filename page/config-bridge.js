// Runs in the extension's isolated world. Passes the settings the page script
// needs (debug logging) to the MAIN world as a JSON string.
chrome.storage.local.get({ debug: false }, (settings) => {
  window.dispatchEvent(
    new CustomEvent('cwef-config', { detail: JSON.stringify({ debug: !!settings.debug }) }),
  );
});
