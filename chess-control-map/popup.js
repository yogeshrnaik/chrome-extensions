const STORAGE_KEY = 'controlMapEnabled';
const STYLE_KEY = 'controlMapStyle';
const DEFAULT_STYLE = { markers: 'dots', tint: 'none', arrows: true };

const checkbox = document.getElementById('enabled');
const markers = document.getElementById('markers');
const tint = document.getElementById('tint');
const arrows = document.getElementById('arrows');

chrome.storage.local.get([STORAGE_KEY, STYLE_KEY], result => {
    const style = { ...DEFAULT_STYLE, ...result[STYLE_KEY] };
    checkbox.checked = Boolean(result[STORAGE_KEY]);
    markers.value = style.markers;
    tint.value = style.tint;
    arrows.checked = Boolean(style.arrows);
});

checkbox.addEventListener('change', () => {
    chrome.storage.local.set({ [STORAGE_KEY]: checkbox.checked });
});

function saveStyle() {
    chrome.storage.local.set({ [STYLE_KEY]: { markers: markers.value, tint: tint.value, arrows: arrows.checked } });
}

markers.addEventListener('change', saveStyle);
tint.addEventListener('change', saveStyle);
arrows.addEventListener('change', saveStyle);
