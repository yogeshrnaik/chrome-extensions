const STORAGE_KEY = 'controlMapEnabled';
const STYLE_KEY = 'controlMapStyle';
const DEFAULT_STYLE = { markers: 'dots', tint: 'none' };

const checkbox = document.getElementById('enabled');
const markers = document.getElementById('markers');
const tint = document.getElementById('tint');

chrome.storage.local.get([STORAGE_KEY, STYLE_KEY], result => {
    const style = { ...DEFAULT_STYLE, ...result[STYLE_KEY] };
    checkbox.checked = Boolean(result[STORAGE_KEY]);
    markers.value = style.markers;
    tint.value = style.tint;
});

checkbox.addEventListener('change', () => {
    chrome.storage.local.set({ [STORAGE_KEY]: checkbox.checked });
});

function saveStyle() {
    chrome.storage.local.set({ [STYLE_KEY]: { markers: markers.value, tint: tint.value } });
}

markers.addEventListener('change', saveStyle);
tint.addEventListener('change', saveStyle);
