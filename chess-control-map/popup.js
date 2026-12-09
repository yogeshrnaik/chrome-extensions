const STORAGE_KEY = 'controlMapEnabled';
const STYLE_KEY = 'controlMapStyle';
const DEFAULT_STYLE = { markers: 'dots', tint: 'none', arrows: 'square', arrowSide: 'both', arrowTargets: 'pieces' };

const checkbox = document.getElementById('enabled');
const selects = ['markers', 'tint', 'arrows', 'arrowSide', 'arrowTargets'].map(key => ({ key, element: document.getElementById(key) }));

// Older saved settings stored arrows as true/false.
function normalizeStyle(saved) {
    const merged = { ...DEFAULT_STYLE, ...saved };
    if (typeof merged.arrows === 'boolean') merged.arrows = merged.arrows ? 'square' : 'off';
    return merged;
}

chrome.storage.local.get([STORAGE_KEY, STYLE_KEY], result => {
    const style = normalizeStyle(result[STYLE_KEY]);
    checkbox.checked = Boolean(result[STORAGE_KEY]);
    selects.forEach(({ key, element }) => { element.value = style[key]; });
});

checkbox.addEventListener('change', () => {
    chrome.storage.local.set({ [STORAGE_KEY]: checkbox.checked });
});

function saveStyle() {
    const style = Object.fromEntries(selects.map(({ key, element }) => [key, element.value]));
    chrome.storage.local.set({ [STYLE_KEY]: style });
}

// The popup can be open while Alt+Shift+A changes the arrows mode on the page.
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STYLE_KEY]) return;
    const style = normalizeStyle(changes[STYLE_KEY].newValue);
    selects.forEach(({ key, element }) => { element.value = style[key]; });
});

selects.forEach(({ element }) => element.addEventListener('change', saveStyle));
