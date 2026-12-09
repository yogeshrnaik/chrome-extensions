const STORAGE_KEY = 'controlMapEnabled';
const STYLE_KEY = 'controlMapStyle';
const DEFAULT_STYLE = {
    markers: 'dots', tint: 'none', arrows: 'square',
    arrowSide: 'both', arrowTargets: 'pieces', arrowKinds: 'all', arrowFocus: 'hover',
};
const ALL_MODE_ONLY = ['arrowFocus', 'arrowKinds', 'arrowSide', 'arrowTargets'];

const checkbox = document.getElementById('enabled');
const selects = ['markers', 'tint', 'arrows', ...ALL_MODE_ONLY].map(key => ({ key, element: document.getElementById(key) }));
const isMac = /Mac/i.test(navigator.platform);

// Older saved settings stored arrows as true/false.
function normalizeStyle(saved) {
    const merged = { ...DEFAULT_STYLE, ...saved };
    if (typeof merged.arrows === 'boolean') merged.arrows = merged.arrows ? 'square' : 'off';
    return merged;
}

function showStyle(style) {
    selects.forEach(({ key, element }) => { element.value = style[key]; });
    // These only matter when every piece draws arrows.
    const isAllMode = style.arrows === 'all';
    ALL_MODE_ONLY.forEach(key => {
        document.getElementById(key).disabled = !isAllMode;
        document.getElementById(`row-${key}`).classList.toggle('dim', !isAllMode);
    });
}

function showShortcuts() {
    document.querySelectorAll('kbd[data-shortcut]').forEach(element => {
        const letter = element.dataset.shortcut;
        element.textContent = isMac ? `⌥⇧${letter}` : `Alt+Shift+${letter}`;
    });
}

chrome.storage.local.get([STORAGE_KEY, STYLE_KEY], result => {
    checkbox.checked = Boolean(result[STORAGE_KEY]);
    showStyle(normalizeStyle(result[STYLE_KEY]));
});

checkbox.addEventListener('change', () => {
    chrome.storage.local.set({ [STORAGE_KEY]: checkbox.checked });
});

function saveStyle() {
    const style = Object.fromEntries(selects.map(({ key, element }) => [key, element.value]));
    showStyle(style);
    chrome.storage.local.set({ [STYLE_KEY]: style });
}

// Shortcuts pressed on the page change the settings while the popup is open.
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STYLE_KEY]) showStyle(normalizeStyle(changes[STYLE_KEY].newValue));
    if (changes[STORAGE_KEY]) checkbox.checked = Boolean(changes[STORAGE_KEY].newValue);
});

selects.forEach(({ element }) => element.addEventListener('change', saveStyle));

document.querySelectorAll('.help').forEach(button => {
    button.addEventListener('click', () => {
        const panel = document.getElementById(button.dataset.help);
        const willOpen = panel.hidden;
        panel.hidden = !willOpen;
        button.setAttribute('aria-expanded', String(willOpen));
    });
});

showShortcuts();
