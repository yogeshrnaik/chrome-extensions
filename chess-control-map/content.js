(function () {
    const STORAGE_KEY = 'controlMapEnabled';
    const OVERLAY_CLASS = 'ccm-overlay';
    const STYLE_KEY = 'controlMapStyle';
    const DEFAULT_STYLE = {
        markers: 'dots', tint: 'none', arrows: 'square',
        arrowSide: 'both', arrowTargets: 'pieces', arrowKinds: 'all', arrowFocus: 'hover',
    };

    // Older saved settings stored arrows as true/false.
    function normalizeStyle(saved) {
        const merged = { ...DEFAULT_STYLE, ...saved };
        if (typeof merged.arrows === 'boolean') merged.arrows = merged.arrows ? 'square' : 'off';
        return merged;
    }
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const PANEL_ID = 'ccm-panel';
    const engine = ChessControlEngine;
    const MAX_DOTS = 6;
    const SETTLE_DELAY_MS = 260;
    const TINT_FULL_AT = 3;
    const TINT_MAX_ALPHA = 0.5;

    let enabled = false;
    let style = { ...DEFAULT_STYLE };
    let board = null;
    let overlay = null;
    let cells = [];
    let arrowLayer = null;
    let selected = null;
    let hover = null;
    let lastDraw = null;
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
            .${OVERLAY_CLASS} .ccm-arrows { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
            #${PANEL_ID} { position:fixed; right:16px; bottom:16px; width:290px; box-sizing:border-box; padding:12px 14px; z-index:2147483000;
                background:#262421; color:#f4f4f0; border-radius:10px; box-shadow:0 6px 24px rgba(0,0,0,.45);
                font:13px/1.45 -apple-system, system-ui, sans-serif; }
            #${PANEL_ID} .ccm-title { display:flex; justify-content:space-between; align-items:center; font-weight:700; font-size:15px; }
            #${PANEL_ID} .ccm-close { background:none; border:0; color:#aaa; font-size:18px; line-height:1; cursor:pointer; padding:0 2px; }
            #${PANEL_ID} .ccm-row { margin-top:8px; }
            #${PANEL_ID} .ccm-label { color:#a8a6a0; font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
            #${PANEL_ID} .ccm-verdict { font-weight:700; margin-top:10px; }
            #${PANEL_ID} .ccm-bad { color:#ff9a8f; } #${PANEL_ID} .ccm-good { color:#9be09b; }
            #${PANEL_ID} .ccm-detail { color:#cfcdc6; margin-top:2px; }
            #${PANEL_ID} .ccm-hint { color:#7d7b75; font-size:11px; margin-top:10px; }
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
        arrowLayer = document.createElementNS(SVG_NS, 'svg');
        arrowLayer.setAttribute('class', 'ccm-arrows');
        arrowLayer.setAttribute('viewBox', '0 0 8 8');
        overlay.appendChild(arrowLayer);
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

    const colorName = color => (color === 'w' ? 'White' : 'Black');
    const plural = count => (count === 1 ? 'point' : 'points');

    function svgElement(name, attributes) {
        const element = document.createElementNS(SVG_NS, name);
        Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
        return element;
    }

    function squareCenter(rank, file, flipped) {
        return { x: (flipped ? 7 - file : file) + 0.5, y: (flipped ? rank : 7 - rank) + 0.5 };
    }

    const BOLD_ARROW = { outline: 0.15, shaft: 0.08, headLength: 0.3, headHalfWidth: 0.17, startGap: 0.3, endGap: 0.26, opacity: 0.92 };
    const THIN_ARROW = { outline: 0.075, shaft: 0.035, headLength: 0.17, headHalfWidth: 0.08, startGap: 0.22, endGap: 0.2, opacity: 0.8 };
    const DASH_PATTERN = '0.09 0.07';

    // One arrow between two squares: outline first, then the coloured fill on top. Dashed means "protects".
    function arrowFrom(piece, target, flipped, look, dashed) {
        const from = squareCenter(piece.rank, piece.file, flipped);
        const to = squareCenter(target.rank, target.file, flipped);
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        const ux = (to.x - from.x) / length;
        const uy = (to.y - from.y) / length;
        const start = { x: from.x + ux * look.startGap, y: from.y + uy * look.startGap };
        const tip = { x: to.x - ux * look.endGap, y: to.y - uy * look.endGap };
        const base = { x: tip.x - ux * look.headLength, y: tip.y - uy * look.headLength };
        const wing = look.headHalfWidth;
        const head = [tip, { x: base.x - uy * wing, y: base.y + ux * wing }, { x: base.x + uy * wing, y: base.y - ux * wing }]
            .map(point => `${point.x},${point.y}`).join(' ');
        const isWhite = piece.color === 'w';
        const group = svgElement('g', { opacity: look.opacity });
        [[isWhite ? '#1a1a1a' : '#f4f4f0', look.outline, look.outline / 4], [isWhite ? '#fff' : '#1a1a1a', look.shaft, 0]].forEach(([color, width, grow]) => {
            const shaft = svgElement('line', { x1: start.x, y1: start.y, x2: base.x, y2: base.y, stroke: color, 'stroke-width': width, 'stroke-linecap': dashed ? 'butt' : 'round' });
            if (dashed) shaft.setAttribute('stroke-dasharray', DASH_PATTERN);
            group.appendChild(shaft);
            group.appendChild(svgElement('polygon', { points: head, fill: color, stroke: color, 'stroke-width': grow, 'stroke-linejoin': 'round' }));
        });
        return group;
    }

    const FOCUS_ARROW = { outline: 0.11, shaft: 0.055, headLength: 0.24, headHalfWidth: 0.12, startGap: 0.26, endGap: 0.22, opacity: 1 };
    const FADED_OPACITY = 0.1;
    const OVERVIEW_OPACITY = 0.5;

    const touchesSquare = (arrow, square) => square && (
        (arrow.from.rank === square.rank && arrow.from.file === square.file)
        || (arrow.to.rank === square.rank && arrow.to.file === square.file));

    const addArrow = (arrow, flipped, look) =>
        arrowLayer.appendChild(arrowFrom(arrow.from, arrow.to, flipped, look, arrow.kind === 'protect'));

    // Every piece to every square it attacks (solid) or protects (dashed), thin so the board stays readable.
    // With hover focus on, the arrows touching the hovered square stay bright and the rest fade back.
    function drawAllArrows(grid, flipped) {
        const arrows = engine.filterArrows(engine.allArrows(grid), { side: style.arrowSide, targets: style.arrowTargets, kinds: style.arrowKinds });
        if (style.arrowFocus !== 'hover') {
            arrows.forEach(arrow => addArrow(arrow, flipped, THIN_ARROW));
            return;
        }
        const backdrop = { ...THIN_ARROW, opacity: hover ? FADED_OPACITY : OVERVIEW_OPACITY };
        arrows.filter(arrow => !touchesSquare(arrow, hover)).forEach(arrow => addArrow(arrow, flipped, backdrop));
        arrows.filter(arrow => touchesSquare(arrow, hover)).forEach(arrow => addArrow(arrow, flipped, FOCUS_ARROW));
    }

    function drawInspectedArrows(result, flipped) {
        result.attackers.w.concat(result.attackers.b).forEach(attacker => {
            const isProtecting = result.piece && attacker.color === result.piece.color;
            arrowLayer.appendChild(arrowFrom(attacker, selected, flipped, BOLD_ARROW, isProtecting));
        });
    }

    function drawSelectionRing(flipped) {
        const { x, y } = squareCenter(selected.rank, selected.file, flipped);
        arrowLayer.appendChild(svgElement('rect', {
            x: x - 0.47, y: y - 0.47, width: 0.94, height: 0.94, fill: 'none', stroke: '#f5c518', 'stroke-width': 0.07, rx: 0.06,
        }));
    }

    function drawArrowLayer(grid, flipped, result) {
        lastDraw = { grid, flipped, result };
        arrowLayer.replaceChildren();
        if (style.arrows === 'all') drawAllArrows(grid, flipped);
        if (!result) return;
        if (style.arrows !== 'off') drawInspectedArrows(result, flipped);
        drawSelectionRing(flipped);
    }

    function pieceLabel(piece) {
        return `${engine.pieceName(piece.type)} ${engine.squareName(piece.rank, piece.file)}`;
    }

    function describeAttackers(list) {
        return list.length ? list.map(pieceLabel).join(', ') : 'none';
    }

    function controlSummary(result) {
        const white = result.attackers.w.length;
        const black = result.attackers.b.length;
        const owner = white === black ? (white === 0 ? 'Nobody controls it' : 'Contested') : `${colorName(white > black ? 'w' : 'b')} controls it`;
        return `White ${white} · Black ${black}: ${owner}`;
    }

    function captureVerdict(result) {
        const { piece, capture } = result;
        const name = engine.pieceName(piece.type);
        if (!capture.attacked) return { tone: 'good', title: `${colorName(piece.color)} ${name} is not attacked` };
        if (piece.type === 'k') return { tone: 'bad', title: `${colorName(piece.color)} king is in check` };
        const detail = capture.line.map(step => `${pieceLabel(step.attacker)} takes ${engine.pieceName(step.captured.type)}`).join(' → ');
        const attacker = colorName(capture.by);
        if (capture.net > 0) return { tone: 'bad', title: `Hanging: ${attacker} wins ${capture.net} ${plural(capture.net)}`, detail };
        if (capture.net === 0) return { tone: 'neutral', title: `Even trade if ${attacker} captures`, detail };
        return { tone: 'good', title: `Safe: capturing costs ${attacker} ${-capture.net} ${plural(-capture.net)}`, detail };
    }

    const LANDING_LABELS = { p: 'pawn', n: 'knight/bishop', r: 'rook', q: 'queen' };

    function landingLine(color, safe) {
        if (safe.length === engine.LANDING_TYPES.length) return `${colorName(color)}: any piece is safe`;
        if (safe.length === 0) return `${colorName(color)}: no piece is safe`;
        return `${colorName(color)}: safe for ${safe.map(type => LANDING_LABELS[type]).join(', ')}`;
    }

    function landingVerdict(result) {
        return { tone: 'neutral', title: 'Landing a piece here', detail: [landingLine('w', result.landing.w), landingLine('b', result.landing.b)] };
    }

    function textBlock(className, text) {
        const element = document.createElement('div');
        element.className = className;
        element.textContent = text;
        return element;
    }

    function buildPanel(result) {
        const verdict = result.piece ? captureVerdict(result) : landingVerdict(result);
        const name = engine.squareName(selected.rank, selected.file);
        const pieceText = result.piece ? `${colorName(result.piece.color)} ${engine.pieceName(result.piece.type)}` : 'empty';

        const title = textBlock('ccm-title', '');
        const heading = document.createElement('span');
        heading.textContent = `${name} · ${pieceText}`;
        const close = document.createElement('button');
        close.className = 'ccm-close';
        close.textContent = '×';
        close.title = 'Close (Esc)';
        close.addEventListener('click', clearSelection);
        title.append(heading, close);

        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.append(title, textBlock('ccm-row', controlSummary(result)));
        [['w', 'White attackers'], ['b', 'Black attackers']].forEach(([color, label]) => {
            const row = textBlock('ccm-row', '');
            row.append(textBlock('ccm-label', label), textBlock('', describeAttackers(result.attackers[color])));
            panel.appendChild(row);
        });
        panel.appendChild(textBlock(`ccm-verdict ccm-${verdict.tone}`, verdict.title));
        [].concat(verdict.detail || []).forEach(line => panel.appendChild(textBlock('ccm-detail', line)));
        panel.appendChild(textBlock('ccm-hint', 'Shift+click another square, or Esc to close. Pins are ignored.'));
        return panel;
    }

    function removePanel() {
        const existing = document.getElementById(PANEL_ID);
        if (existing) existing.remove();
    }

    function renderInspector(grid, flipped) {
        const result = selected ? engine.inspect(grid, selected.rank, selected.file) : null;
        drawArrowLayer(grid, flipped, result);
        if (!result) {
            removePanel();
            return;
        }
        const panel = buildPanel(result);
        const existing = document.getElementById(PANEL_ID);
        if (existing && existing.textContent === panel.textContent) return;
        removePanel();
        document.body.appendChild(panel);
    }

    function clearSelection() {
        selected = null;
        if (arrowLayer) arrowLayer.replaceChildren();
        removePanel();
    }

    function squareFromPointer(event) {
        const rect = board.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
        const column = Math.floor((x / rect.width) * 8);
        const row = Math.floor((y / rect.height) * 8);
        const flipped = board.classList.contains('flipped');
        return { file: flipped ? 7 - column : column, rank: flipped ? row : 7 - row };
    }

    function redrawArrows() {
        if (lastDraw && arrowLayer) drawArrowLayer(lastDraw.grid, lastDraw.flipped, lastDraw.result);
    }

    // Tracks the square under the mouse so hover focus can highlight its arrows. Only redraws when the square changes.
    function onHover(event) {
        if (!enabled || !board || style.arrows !== 'all' || style.arrowFocus !== 'hover') return;
        const next = squareFromPointer(event);
        const unchanged = next === hover || (next && hover && next.rank === hover.rank && next.file === hover.file);
        if (unchanged) return;
        hover = next;
        redrawArrows();
    }

    // Shift+click inspects a square. The pointer events are swallowed so Chess.com does not also treat it as a move.
    function onPointer(event) {
        if (!enabled || !board || !event.shiftKey) return;
        const square = squareFromPointer(event);
        if (!square) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.type !== 'click') return;
        const isSame = selected && selected.rank === square.rank && selected.file === square.file;
        selected = isSame ? null : square;
        render();
    }

    function render() {
        if (!enabled || !board || !overlay) return;
        const grid = readGrid();
        const control = ChessControlEngine.computeControl(grid);
        const flipped = board.classList.contains('flipped');
        renderInspector(grid, flipped);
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
        style = normalizeStyle(value);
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
        clearSelection();
        if (overlay) overlay.remove();
        overlay = null;
        arrowLayer = null;
        lastDraw = null;
        hover = null;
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
        style = normalizeStyle(result[STYLE_KEY]);
        setEnabled(result[STORAGE_KEY]);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes[STYLE_KEY]) setStyle(changes[STYLE_KEY].newValue);
        if (changes[STORAGE_KEY]) setEnabled(changes[STORAGE_KEY].newValue);
    });

    // Alt+Shift+letter shortcuts. Each cycles one setting through its values.
    const CYCLE_SHORTCUTS = {
        KeyM: { key: 'markers', label: 'Markers', values: { dots: 'Dots', numbers: 'Numbers', none: 'None' } },
        KeyT: { key: 'tint', label: 'Square tint', values: { none: 'Off', gradient: 'Gradient' } },
        KeyS: { key: 'arrowSide', label: 'Arrow side', values: { both: 'Both', w: 'White only', b: 'Black only' } },
        KeyP: { key: 'arrowTargets', label: 'Arrow targets', values: { pieces: 'Pieces only', squares: 'Every square' } },
        KeyK: { key: 'arrowKinds', label: 'Arrow types', values: { all: 'All', attacks: 'Attacks only', protects: 'Protection only', contested: 'Contested pieces' } },
        KeyF: { key: 'arrowFocus', label: 'Hover focus', values: { hover: 'On', off: 'Off' } },
    };
    const ARROW_MODE_NAMES = { off: 'Off', square: 'Inspected square', all: 'All pieces' };
    let toastTimer = null;

    function showToast(message) {
        let toast = document.getElementById('ccm-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'ccm-toast';
            toast.style.cssText = 'position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:2147483001;padding:8px 14px;'
                + 'border-radius:8px;background:#262421;color:#f4f4f0;font:600 13px -apple-system,system-ui,sans-serif;'
                + 'box-shadow:0 4px 16px rgba(0,0,0,.4);pointer-events:none;';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.remove(), 1500);
    }

    function cycleSetting({ key, label, values }) {
        const options = Object.keys(values);
        const next = options[(options.indexOf(style[key]) + 1) % options.length];
        chrome.storage.local.set({ [STYLE_KEY]: { ...style, [key]: next } });
        showToast(`${label}: ${values[next]}`);
    }

    function toggleAllArrows() {
        const next = style.arrows === 'all' ? 'square' : 'all';
        chrome.storage.local.set({ [STYLE_KEY]: { ...style, arrows: next } });
        showToast(`Arrows: ${ARROW_MODE_NAMES[next]}`);
    }

    function isTypingTarget(target) {
        return target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    }

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && selected) clearSelection();
        if (!event.altKey || !event.shiftKey || isTypingTarget(event.target)) return;
        if (event.code === 'KeyC') {
            chrome.storage.local.set({ [STORAGE_KEY]: !enabled });
            showToast(`Square control: ${enabled ? 'Off' : 'On'}`);
        } else if (enabled && event.code === 'KeyA') {
            toggleAllArrows();
        } else if (enabled && CYCLE_SHORTCUTS[event.code]) {
            cycleSetting(CYCLE_SHORTCUTS[event.code]);
        }
    });
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(type => document.addEventListener(type, onPointer, true));
    document.addEventListener('mousemove', onHover, { passive: true });

    setInterval(ensureAttached, 1000);
})();
