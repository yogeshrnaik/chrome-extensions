(function () {
    const STORAGE_KEY = 'controlMapEnabled';
    const OVERLAY_CLASS = 'ccm-overlay';
    const STYLE_KEY = 'controlMapStyle';
    const DEFAULT_STYLE = { markers: 'dots', tint: 'none' };
    const MAX_DOTS = 6;
    const SETTLE_DELAY_MS = 260;
    const TINT_FULL_AT = 3;
    const TINT_MAX_ALPHA = 0.5;

    let enabled = false;
    let style = { ...DEFAULT_STYLE };
    let board = null;
    let overlay = null;
    let cells = [];
    let boardObserver = null;
    let resizeObserver = null;
    let frameRequested = false;

    // const isBotGamePage = () => location.pathname.startsWith('/play/computer');
    // const isLiveGamePage = () => location.pathname.startsWith('/play') && !isBotGamePage();

    function injectStyles() {
        if (document.getElementById('ccm-styles')) return;
        const style = document.createElement('style');
        style.id = 'ccm-styles';
        style.textContent = `
            .${OVERLAY_CLASS} { position:absolute; inset:0; z-index:5; pointer-events:none;
                display:grid; grid-template-columns:repeat(8,1fr); grid-template-rows:repeat(8,1fr); }
            .${OVERLAY_CLASS} .ccm-cell { position:relative; }
            .${OVERLAY_CLASS} .ccm-dots { position:absolute; bottom:4%; display:flex; flex-wrap:wrap-reverse;
                gap:calc(var(--ccm-dot) * 0.25); max-width:46%; }
            .${OVERLAY_CLASS} .ccm-white { left:4%; }
            .${OVERLAY_CLASS} .ccm-black { right:4%; justify-content:flex-end; }
            .${OVERLAY_CLASS} .ccm-dot { width:var(--ccm-dot); height:var(--ccm-dot); border-radius:50%; box-sizing:border-box; }
            .${OVERLAY_CLASS} .ccm-white .ccm-dot { background:#fff; border:1px solid #1a1a1a; }
            .${OVERLAY_CLASS} .ccm-black .ccm-dot { background:#1a1a1a; border:1px solid #f4f4f0; }
            .${OVERLAY_CLASS} .ccm-count { box-sizing:border-box; min-width:calc(var(--ccm-font) * 1.5); padding:0 calc(var(--ccm-font) * 0.25);
                border-radius:calc(var(--ccm-font) * 0.4); font:700 var(--ccm-font)/1.35 -apple-system, system-ui, sans-serif; text-align:center; }
            .${OVERLAY_CLASS} .ccm-white .ccm-count { background:#fff; color:#1a1a1a; border:1px solid #1a1a1a; }
            .${OVERLAY_CLASS} .ccm-black .ccm-count { background:#1a1a1a; color:#fff; border:1px solid #f4f4f0; }
        `;
        document.head.appendChild(style);
    }

    function findBoard() {
        return document.querySelector('wc-chess-board') || document.querySelector('chess-board');
    }

    function readGrid() {
        const classNames = Array.from(board.querySelectorAll('.piece')).map(piece => piece.className);
        return ChessControlEngine.parsePieces(classNames);
    }

    function buildOverlay() {
        overlay = document.createElement('div');
        overlay.className = OVERLAY_CLASS;
        cells = [];
        for (let rank = 0; rank < 8; rank++) {
            for (let file = 0; file < 8; file++) {
                const cell = document.createElement('div');
                cell.className = 'ccm-cell';
                const white = document.createElement('div');
                white.className = 'ccm-dots ccm-white';
                const black = document.createElement('div');
                black.className = 'ccm-dots ccm-black';
                cell.append(white, black);
                overlay.appendChild(cell);
                cells.push({ rank, file, cell, white, black });
            }
        }
        board.appendChild(overlay);
        updateDotSize();
    }

    function updateDotSize() {
        if (!board || !overlay) return;
        const squareSize = board.getBoundingClientRect().width / 8;
        overlay.style.setProperty('--ccm-dot', `${Math.max(5, Math.round(squareSize * 0.13))}px`);
        overlay.style.setProperty('--ccm-font', `${Math.max(8, Math.round(squareSize * 0.2))}px`);
    }

    function fillDots(container, count) {
        const shown = Math.min(count, MAX_DOTS);
        while (container.children.length > shown) container.lastChild.remove();
        while (container.children.length < shown) {
            const dot = document.createElement('span');
            dot.className = 'ccm-dot';
            container.appendChild(dot);
        }
    }

    function fillCount(container, count) {
        if (count === 0) {
            container.replaceChildren();
            return;
        }
        let badge = container.firstElementChild;
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'ccm-count';
            container.appendChild(badge);
        }
        badge.textContent = String(count);
    }

    function fillMarkers(container, count) {
        if (style.markers === 'dots') fillDots(container, count);
        else if (style.markers === 'numbers') fillCount(container, count);
        else container.replaceChildren();
    }

    // Black-leaning squares get a dark wash, white-leaning ones a light wash; the more lopsided, the stronger.
    function tintColor(whiteCount, blackCount) {
        if (whiteCount === 0 && blackCount === 0) return '';
        const net = whiteCount - blackCount;
        if (net === 0) return 'rgba(128, 128, 128, 0.3)';
        const alpha = Math.min(Math.abs(net) / TINT_FULL_AT, 1) * TINT_MAX_ALPHA;
        return net > 0 ? `rgba(255, 255, 255, ${alpha})` : `rgba(0, 0, 0, ${alpha})`;
    }

    function clearMarkers() {
        cells.forEach(({ white, black }) => {
            white.replaceChildren();
            black.replaceChildren();
        });
    }

    function render() {
        if (!enabled || !board || !overlay) return;
        const control = ChessControlEngine.computeControl(readGrid());
        const flipped = board.classList.contains('flipped');
        cells.forEach(({ rank, file, cell, white, black }) => {
            const whiteCount = control.w[rank][file];
            const blackCount = control.b[rank][file];
            cell.style.gridColumn = String((flipped ? 7 - file : file) + 1);
            cell.style.gridRow = String((flipped ? rank : 7 - rank) + 1);
            cell.style.background = style.tint === 'gradient' ? tintColor(whiteCount, blackCount) : '';
            fillMarkers(white, whiteCount);
            fillMarkers(black, blackCount);
        });
    }

    function setStyle(value) {
        style = { ...DEFAULT_STYLE, ...value };
        clearMarkers();
        render();
    }

    function scheduleRender() {
        if (frameRequested) return;
        frameRequested = true;
        requestAnimationFrame(() => {
            frameRequested = false;
            render();
        });
        setTimeout(render, SETTLE_DELAY_MS);
    }

    function isOwnMutation(records) {
        return records.every(record => overlay && overlay.contains(record.target));
    }

    function attach() {
        board = findBoard();
        if (!board) return;
        injectStyles();
        buildOverlay();
        boardObserver = new MutationObserver(records => {
            if (!isOwnMutation(records)) scheduleRender();
        });
        boardObserver.observe(board, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        resizeObserver = new ResizeObserver(updateDotSize);
        resizeObserver.observe(board);
        render();
    }

    function detach() {
        if (boardObserver) boardObserver.disconnect();
        if (resizeObserver) resizeObserver.disconnect();
        boardObserver = null;
        resizeObserver = null;
        if (overlay) overlay.remove();
        overlay = null;
        cells = [];
        board = null;
    }

    // Chess.com is a single-page app: the board element can be replaced when you navigate.
    function ensureAttached() {
        // const shouldShow = enabled && !isLiveGamePage();
        const shouldShow = enabled;
        if (!shouldShow) {
            if (overlay) detach();
            return;
        }
        const current = findBoard();
        const overlayLost = overlay && !board.contains(overlay);
        if (!current || current !== board || overlayLost) {
            detach();
            attach();
        }
    }

    function setEnabled(value) {
        enabled = Boolean(value);
        ensureAttached();
    }

    chrome.storage.local.get([STORAGE_KEY, STYLE_KEY], result => {
        style = { ...DEFAULT_STYLE, ...result[STYLE_KEY] };
        setEnabled(result[STORAGE_KEY]);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes[STYLE_KEY]) setStyle(changes[STYLE_KEY].newValue);
        if (changes[STORAGE_KEY]) setEnabled(changes[STORAGE_KEY].newValue);
    });

    document.addEventListener('keydown', event => {
        const isToggleShortcut = event.altKey && event.shiftKey && event.code === 'KeyC';
        if (isToggleShortcut) chrome.storage.local.set({ [STORAGE_KEY]: !enabled });
    });

    setInterval(ensureAttached, 1000);
})();
