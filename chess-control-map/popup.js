const STORAGE_KEY = 'controlMapEnabled';
const checkbox = document.getElementById('enabled');

chrome.storage.local.get(STORAGE_KEY, result => {
    checkbox.checked = Boolean(result[STORAGE_KEY]);
});

checkbox.addEventListener('change', () => {
    chrome.storage.local.set({ [STORAGE_KEY]: checkbox.checked });
});
