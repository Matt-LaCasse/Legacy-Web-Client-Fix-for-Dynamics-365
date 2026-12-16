// Opens the settings page when the toolbar icon is clicked. The extension's
// page scripts are declared in manifest.json; nothing else runs here.
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
