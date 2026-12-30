var options,
    hoverZoomPlugins = hoverZoomPlugins || [],
    saveTimer = null,
    toastTimer = null;

const actionKeys = [
    'actionKey', 'toggleKey', 'closeKey', 'hideKey', 'banKey',
    'openImageInWindowKey', 'openImageInTabKey', 'lockImageKey',
    'saveImageKey', 'fullZoomKey', 'prevImgKey', 'nextImgKey',
    'flipImageKey', 'rotateImageKey', 'copyImageKey', 'copyImageUrlKey'
];

// Options that are only enabled for Chromium-based browsers
const chromiumOnly = [];

function showToast(msgKey, kind = 'success') {
    const el = document.getElementById('msgtxt');
    if (!el) return;
    const text = chrome.i18n.getMessage(msgKey);
    if (!text) return;
    clearTimeout(toastTimer);
    el.className = `toast ${kind} is-visible`;
    el.textContent = text;
    toastTimer = setTimeout(() => {
        el.classList.remove('is-visible');
    }, 2400);
}

function normalizeHexColor(value) {
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())) {
        return value.trim().toLowerCase();
    }
    return '#ffffff';
}

function sanitizeDownloadFolder(value) {
    let v = (value || '').trim();
    if (!v) return '';
    v = v.replace(/[!*:?"<>|]/g, '').replace(/[\/\\]+/g, '/').replace(/\/ +\//, '/');
    v = v.replace(/ *\/ */g, '/');
    v = v.replace(/^\//, '');
    if (v && !v.endsWith('/')) v += '/';
    return v;
}

function sanitizeDownloadFilename(value) {
    return (value || '').trim().replace(/[!*:?"<>|\/\\]/g, '');
}

function getNumericBounds(el) {
    const pair = el.dataset.rangePair ? document.getElementById(el.dataset.rangePair) : null;
    const minStr = pair ? pair.min : el.dataset.min;
    const maxStr = pair ? pair.max : el.dataset.max;
    return {
        pair,
        min: minStr !== undefined && minStr !== '' ? parseFloat(minStr) : null,
        max: maxStr !== undefined && maxStr !== '' ? parseFloat(maxStr) : null
    };
}

function clampNumeric(value, min, max, isInt) {
    let num = isInt ? parseInt(value, 10) : parseFloat(value);
    if (Number.isNaN(num)) num = min !== null ? min : 0;
    if (min !== null && num < min) num = min;
    if (max !== null && num > max) num = max;
    return num;
}

function syncColorReadout(hex) {
    const label = document.getElementById('lblFrameBackgroundColor');
    if (label) label.textContent = hex;
}

function syncActionKeyFlags() {
    let rightButtonActive = false;
    let middleButtonActive = false;
    options.rightShortClickAndHold = false;
    options.middleShortClickAndHold = false;
    options.rightShortClick = false;
    options.middleShortClick = false;

    actionKeys.forEach(key => {
        const val = options[key];
        switch (val) {
            case -3:
                options.rightShortClick = true;
            case -1:
                if (rightButtonActive) options.rightShortClickAndHold = true;
                else rightButtonActive = true;
                break;
            case -4:
                options.middleShortClick = true;
            case -2:
                if (middleButtonActive) options.middleShortClickAndHold = true;
                else middleButtonActive = true;
                break;
            default:
        }
    });
}

function readControlsToOptions() {
    document.querySelectorAll('[data-option]').forEach(el => {
        const key = el.dataset.option;
        if (el.type === 'checkbox') {
            options[key] = el.checked;
            return;
        }
        if (el.tagName === 'SELECT') {
            options[key] = el.value;
            return;
        }
        if (el.type === 'color') {
            const hex = normalizeHexColor(el.value);
            el.value = hex;
            syncColorReadout(hex);
            options[key] = hex;
            return;
        }

        if (el.dataset.sanitize === 'folder') {
            el.value = sanitizeDownloadFolder(el.value);
            options[key] = el.value;
            return;
        }
        if (el.dataset.sanitize === 'filename') {
            el.value = sanitizeDownloadFilename(el.value);
            options[key] = el.value;
            return;
        }

        if (el.dataset.unit === 'ms') {
            const sec = clampNumeric(el.value, 0, null, false);
            el.value = String(sec);
            options[key] = Math.round(sec * 1000);
            return;
        }

        const scale = el.dataset.scale ? parseFloat(el.dataset.scale) : 1;
        const isInt = el.dataset.type === 'int';
        const { pair, min, max } = getNumericBounds(el);

        if (isInt || el.dataset.type === 'float') {
            const num = clampNumeric(el.value, min, max, isInt);
            el.value = String(num);
            if (pair) pair.value = String(num);
            options[key] = scale !== 1 ? num / scale : num;
            return;
        }

        options[key] = el.value;
    });

    const themeSel = document.getElementById('selTheme');
    if (themeSel) {
        options.theme = themeSel.value;
        options.darkMode = themeSel.value === 'dark';
    }

    options.excludedSites = document.querySelectorAll('#selExcludedSites li span')
        .values().map(span => span.textContent).toArray();

    const pluginCheckboxes = document.querySelectorAll('#tblPlugins input.chkPlugin');
    if (pluginCheckboxes.length > 0) {
        options.disabledPlugins = [];
        pluginCheckboxes.forEach(chk => {
            if (!chk.checked) {
                options.disabledPlugins.push(chk.id.slice('chkPlugin'.length));
            }
        });
    }

    actionKeys.forEach(key => {
        const id = key[0].toUpperCase() + key.substring(1);
        const sel = document.getElementById('sel' + id);
        if (sel) options[key] = parseInt(sel.value, 10);
    });
    syncActionKeyFlags();
}

function writeOptionsToControls() {
    document.querySelectorAll('[data-option]').forEach(el => {
        const key = el.dataset.option;
        const val = options[key];

        if (el.type === 'checkbox') {
            el.checked = Boolean(val);
            return;
        }
        if (el.tagName === 'SELECT') {
            el.value = val !== undefined ? String(val) : '';
            return;
        }
        if (el.type === 'color') {
            const hex = normalizeHexColor(val);
            el.value = hex;
            syncColorReadout(hex);
            return;
        }
        if (el.dataset.unit === 'ms') {
            el.value = String((val || 0) / 1000);
            return;
        }

        const scale = el.dataset.scale ? parseFloat(el.dataset.scale) : 1;
        const { pair } = getNumericBounds(el);
        let displayVal = val !== undefined ? val : '';
        if (scale !== 1 && displayVal !== '') {
            displayVal = Math.round(Number(displayVal) * scale);
        }
        el.value = String(displayVal);
        if (pair) pair.value = String(displayVal);
    });

    const themeSel = document.getElementById('selTheme');
    if (themeSel) themeSel.value = resolveTheme(options);
    applyTheme(options);

    const list = document.getElementById('selExcludedSites');
    list.textContent = '';
    (options.excludedSites || []).forEach(site => appendExcludedSite(site));

    actionKeys.forEach(key => {
        const id = key[0].toUpperCase() + key.substring(1);
        const sel = document.getElementById('sel' + id);
        if (sel) sel.value = String(options[key]);
    });
    syncActionKeyFlags();

    syncPluginsFromOptions();
    updateWhitelistHeading();
    updateDependentControls();
}

async function saveOptions(msgKey = 'optSaved') {
    readControlsToOptions();
    await optionsStorageSet(options);
    sendOptions(options);
    if (msgKey) showToast(msgKey, 'success');
}

function scheduleSave(immediate = false, msgKey = 'optSaved') {
    clearTimeout(saveTimer);
    if (immediate) {
        saveTimer = null;
        saveOptions(msgKey);
        return;
    }
    saveTimer = setTimeout(() => {
        saveTimer = null;
        saveOptions(msgKey);
    }, 150);
}

async function restoreOptions(overrideOptions) {
    options = overrideOptions || await loadOptions();
    writeOptionsToControls();
}

function setGroupDisabled(containerId, disabled) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.classList.toggle('is-disabled', disabled);
    el.querySelectorAll('input, select, button, textarea').forEach(ctrl => {
        ctrl.disabled = disabled;
    });
    if (el.matches('input, select, button, textarea')) {
        el.disabled = disabled;
    }
}

function updateDependentControls() {
    setGroupDisabled('divAmbilight', !document.getElementById('chkAmbilightEnabled').checked);
    setGroupDisabled('divHideMouseCursor', !document.getElementById('chkHideMouseCursor').checked);
    setGroupDisabled('txtDownloadReplaceOriginalFilename', !document.getElementById('chkDownloadReplaceOriginalFilename').checked);
    setGroupDisabled('selectUseSeparateTabOrWindowForUnloadableUrls', !document.getElementById('chkUseSeparateTabOrWindowForUnloadableUrlsEnabled').checked);
}

function updateWhitelistHeading() {
    const heading = document.getElementById('lblToggle');
    const checked = document.getElementById('chkWhiteListMode').checked;
    heading.textContent = chrome.i18n.getMessage(checked ? 'optSectionSitesEnabled' : 'optSectionSitesDisabled');
}

function initActionKeys() {
    const table = document.getElementById('tableActionKeys');
    const frag = document.createDocumentFragment();

    actionKeys
        .filter(key => isChromiumBased || !chromiumOnly.includes(key))
        .forEach(key => {
            const id = key[0].toUpperCase() + key.substring(1);
            const title = chrome.i18n.getMessage('opt' + id + 'Title');
            const description = chrome.i18n.getMessage('opt' + id + 'Description');

            const tr = document.createElement('tr');
            const tdInfo = document.createElement('td');
            const titleDiv = document.createElement('div');
            titleDiv.className = 'action-key-title';
            titleDiv.textContent = title;
            tdInfo.appendChild(titleDiv);

            if (description) {
                const descP = document.createElement('p');
                descP.className = 'action-key-desc';
                descP.textContent = description;
                tdInfo.appendChild(descP);
            }

            const tdSelect = document.createElement('td');
            const sel = document.createElement('select');
            sel.id = 'sel' + id;
            sel.className = 'actionKey';
            loadKeys(sel);
            sel.addEventListener('change', selKeyOnChange);

            tdSelect.appendChild(sel);
            tr.append(tdInfo, tdSelect);
            frag.appendChild(tr);
        });

    table.appendChild(frag);
}

function selKeyOnChange(event) {
    const noneKey = '0';
    const currSel = event.target;
    if (currSel.value !== noneKey) {
        document.querySelectorAll('.actionKey').forEach(sel => {
            if (sel !== currSel && sel.value === currSel.value) {
                sel.value = noneKey;
            }
        });
    }
    scheduleSave(true);
}

function createRemoveIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('icon');

    const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M4 4l8 8M12 4l-8 8');
    svg.appendChild(p1);
    return svg;
}

function appendExcludedSite(site) {
    const list = document.getElementById('selExcludedSites');
    const exists = list.querySelectorAll('span').values().some(s => s.textContent === site);
    if (exists) return false;

    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = site;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-icon';
    btn.setAttribute('aria-label', `Remove ${site}`);
    btn.appendChild(createRemoveIcon());
    btn.addEventListener('click', () => {
        li.remove();
        scheduleSave(true);
    });

    li.append(span, btn);
    list.appendChild(li);
    return true;
}

function addExcludedSiteFromInput() {
    const field = document.getElementById('txtAddExcludedSite');
    try {
        let val = field.value.trim();
        if (!val) return;
        if (!val.includes('://')) val = 'http://' + val;
        let site = new URL(val).hostname;
        if (site.startsWith('www.')) site = site.slice(4);
        if (site && appendExcludedSite(site)) {
            scheduleSave(true);
        }
        field.value = '';
        field.focus();
    } catch {
        // ignore invalid URL input
    }
}

async function initPermission(permission, checkboxId) {
    const checkbox = document.getElementById(checkboxId);
    if (!checkbox) return;

    const contained = await new Promise(resolve => {
        chrome.permissions.contains({ permissions: [permission] }, resolve);
    });
    checkbox.checked = Boolean(contained);

    checkbox.addEventListener('change', async () => {
        if (checkbox.checked) {
            const granted = await new Promise(resolve => {
                chrome.permissions.request({ permissions: [permission] }, resolve);
            });
            if (granted === false) checkbox.checked = false;
        } else {
            const removed = await new Promise(resolve => {
                chrome.permissions.remove({ permissions: [permission] }, resolve);
            });
            if (removed === false) checkbox.checked = true;
        }
    });
}

function getPluginPaths() {
    const paths = [];
    const manifest = chrome.runtime.getManifest();
    manifest.content_scripts.forEach(script => {
        script.js.forEach(path => {
            const split = path.split('/');
            if (split.includes('plugins')) {
                paths.push(split[split.length - 1]);
            }
        });
    });
    paths.sort();
    return paths;
}

async function loadPlugins() {
    const paths = getPluginPaths();
    await Promise.all(paths.map(plugin => new Promise(resolve => {
        const script = document.createElement('script');
        script.src = '../plugins/' + plugin;
        script.onload = script.onerror = resolve;
        document.body.appendChild(script);
    })));
    populatePluginsTable();
}

function populatePluginsTable() {
    const grid = document.getElementById('tblPlugins');
    grid.textContent = '';

    const plugins = [...new Set(hoverZoomPlugins.map(p => p.name))].sort(Intl.Collator().compare);
    const disabledSet = new Set(options.disabledPlugins || []);
    const frag = document.createDocumentFragment();

    plugins.forEach(plugin => {
        const slug = plugin.replace(/[^\w\-_]/g, '').toLowerCase();
        const chkId = 'chkPlugin' + slug;

        const label = document.createElement('label');
        label.className = 'check-row';
        label.htmlFor = chkId;
        label.dataset.pluginName = plugin.toLowerCase();

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = chkId;
        chk.className = 'chkPlugin';
        chk.checked = !disabledSet.has(slug);
        chk.addEventListener('change', () => {
            updatePluginCount();
            scheduleSave(false);
        });

        const text = document.createElement('span');
        text.textContent = plugin;

        label.append(chk, text);
        frag.appendChild(label);
    });

    grid.appendChild(frag);
    filterPlugins();
    updatePluginCount();
}

function syncPluginsFromOptions() {
    const disabledSet = new Set(options.disabledPlugins || []);
    document.querySelectorAll('#tblPlugins input.chkPlugin').forEach(chk => {
        const slug = chk.id.slice('chkPlugin'.length);
        chk.checked = !disabledSet.has(slug);
    });
    updatePluginCount();
}

function updatePluginCount() {
    const all = document.querySelectorAll('#tblPlugins input.chkPlugin');
    const label = document.getElementById('lblPluginCount');
    if (!label || all.length === 0) return;
    const enabled = all.values().filter(chk => chk.checked).reduce(n => n + 1, 0);
    const msg = chrome.i18n.getMessage('optPluginCount', [String(enabled), String(all.length)]);
    label.textContent = msg || `${enabled} of ${all.length} enabled`;
}

function filterPlugins() {
    const query = document.getElementById('txtFilterPlugins').value.trim().toLowerCase();
    document.querySelectorAll('#tblPlugins label.check-row').forEach(label => {
        label.hidden = query !== '' && !label.dataset.pluginName.includes(query);
    });
}

function setVisiblePluginsChecked(checked) {
    document.querySelectorAll('#tblPlugins label.check-row').forEach(label => {
        if (label.hidden) return;
        const chk = label.querySelector('input.chkPlugin');
        if (chk) chk.checked = checked;
    });
    updatePluginCount();
    scheduleSave(true);
}

function initTabs() {
    const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
    const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

    function activate(tabName, updateHash = true) {
        const match = tabs.find(t => t.dataset.tab === tabName) || tabs[0];
        const targetName = match.dataset.tab;
        tabs.forEach(t => {
            const active = t === match;
            t.setAttribute('aria-selected', active ? 'true' : 'false');
            t.tabIndex = active ? 0 : -1;
        });
        panels.forEach(p => {
            p.hidden = p.id !== 'panel-' + targetName;
        });
        if (updateHash && location.hash !== '#' + targetName) {
            history.replaceState(null, '', '#' + targetName);
        }
    }

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => activate(tab.dataset.tab));
        tab.addEventListener('keydown', event => {
            let next = index;
            if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % tabs.length;
            else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            else return;
            event.preventDefault();
            tabs[next].focus();
            activate(tabs[next].dataset.tab);
        });
    });

    window.addEventListener('hashchange', () => {
        const hash = location.hash.replace(/^#/, '');
        if (hash && tabs.some(t => t.dataset.tab === hash)) activate(hash, false);
    });

    document.querySelectorAll('a.faq-jump[data-focus]').forEach(link => {
        link.addEventListener('click', event => {
            event.preventDefault();
            const targetTab = (link.getAttribute('href') || '').replace(/^#/, '');
            if (targetTab) activate(targetTab);
            const targetEl = document.getElementById(link.dataset.focus);
            if (targetEl) {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                targetEl.focus({ preventScroll: true });
            }
        });
    });

    const initial = location.hash.replace(/^#/, '') || 'general';
    activate(initial, false);
}

function bindDeclarativeControls() {
    // Sync paired range sliders -> text boxes smoothly on input
    document.querySelectorAll('input[type="range"][data-text-pair]').forEach(range => {
        const textEl = document.getElementById(range.dataset.textPair);
        range.addEventListener('input', () => {
            if (textEl) textEl.value = range.value;
            scheduleSave(false);
        });
        range.addEventListener('change', () => {
            if (textEl) textEl.value = range.value;
            scheduleSave(true);
        });
    });

    document.querySelectorAll('[data-option]').forEach(el => {
        if (el.type === 'color') {
            el.addEventListener('input', () => {
                syncColorReadout(normalizeHexColor(el.value));
                scheduleSave(false);
            });
            el.addEventListener('change', () => scheduleSave(true));
            return;
        }

        if (el.type === 'text' || el.type === 'number') {
            el.addEventListener('keydown', event => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    el.blur();
                }
            });
        }

        el.addEventListener('change', () => {
            updateWhitelistHeading();
            updateDependentControls();
            scheduleSave(el.type === 'checkbox' || el.tagName === 'SELECT');
        });
    });

    const themeSel = document.getElementById('selTheme');
    themeSel.addEventListener('change', () => {
        options.theme = themeSel.value;
        options.darkMode = themeSel.value === 'dark';
        applyTheme(options);
        scheduleSave(true);
    });
}

function setupResetButton() {
    const dialog = document.getElementById('dlgResetConfirm');
    const confirmBtn = document.getElementById('btnResetConfirm');
    if (!dialog || !confirmBtn) return;

    confirmBtn.addEventListener('click', async () => {
        dialog.close();
        options = Object.assign({}, factorySettings);
        writeOptionsToControls();
        await optionsStorageSet(options);
        sendOptions(options);
        showToast('optResetDone', 'info');
    });
}

function setupSupportDialog() {
    const dialog = document.getElementById('dlgSupport');
    if (!dialog) return;

    function openFromHash() {
        if (location.hash !== '#support') return;
        if (!dialog.open) dialog.showModal();
        history.replaceState(null, '', location.pathname + location.search);
    }

    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });

    window.addEventListener('hashchange', openFromHash);
    openFromHash();
}

async function importSettings() {
    const box = document.getElementById('txtBoxImportExportSettings');
    let jsonImport;
    try {
        // drop null values, so that defaults are used instead (see optionsStorageGet)
        jsonImport = await Promise.try(() => JSON.parse(box.value, (key, value) => value ?? undefined));
        const required = [jsonImport.centerImages, jsonImport.fullZoomKey, jsonImport.hideMouseCursor];
        if (required.some(v => typeof v === 'undefined')) {
            throw new Error('Not a valid HZ+ import JSON');
        }
    } catch {
        showToast('optImportFailed', 'danger');
        return;
    }

    options = Object.assign({}, factorySettings, jsonImport);
    writeOptionsToControls();
    await optionsStorageSet(options);
    sendOptions(options);
    box.value = '';
    showToast('optImport', 'success');
}

function exportSettings() {
    readControlsToOptions();
    const box = document.getElementById('txtBoxImportExportSettings');
    box.value = JSON.stringify(options, null, 2);
    box.focus();
    box.select();
}

async function copyExportSettings() {
    const box = document.getElementById('txtBoxImportExportSettings');
    if (!box.value.trim()) exportSettings();
    try {
        await navigator.clipboard.writeText(box.value);
        showToast('msgCopied', 'success');
    } catch {
        box.focus();
        box.select();
    }
}

function onMessage(message) {
    if (message.action === 'optionsChanged' && message.options) {
        restoreOptions(message.options);
    }
}

function detectBrowserInfo() {
    const brands = navigator.userAgentData?.brands;
    if (brands) {
        for (const [brandName, label] of [
            ['Microsoft Edge', 'Edge'],
            ['Google Chrome', 'Chrome'],
            ['Chromium', 'Chromium']
        ]) {
            const match = brands.find(item => item.brand === brandName);
            if (match?.version) return `${label} ${match.version}`;
        }
    }
    const ua = navigator.userAgent || '';
    const ff = ua.match(/Firefox\/(\d+)/);
    if (ff) return `Firefox ${ff[1]}`;
    const edge = ua.match(/Edg\/(\d+)/);
    if (edge) return `Edge ${edge[1]}`;
    const chrome = ua.match(/Chrome\/(\d+)/);
    if (chrome) return `Chrome ${chrome[1]}`;
    return '';
}

document.addEventListener('DOMContentLoaded', async () => {
    options = await loadOptions();
    applyTheme(options);
    initTabs();
    initTooltips();
    initActionKeys();
    i18n();

    const version = chrome.runtime.getManifest().version;
    const versionEl = document.getElementById('version');
    versionEl.textContent = chrome.i18n.getMessage('optFooterVersionCopyright', [
        version,
        new Date().getFullYear()
    ]);

    const reportLink = document.getElementById('lnkReportIssue');
    if (reportLink) {
        const params = new URLSearchParams({ template: 'bug-report.yml', version });
        const browser = detectBrowserInfo();
        if (browser) params.set('browser', browser);
        reportLink.href = `https://github.com/extesy/hoverzoom/issues/new?${params.toString()}`;
    }

    await initPermission('history', 'chkAddToHistory');
    await initPermission('downloads', 'chkAllowMediaSaving');

    writeOptionsToControls();
    bindDeclarativeControls();
    setupResetButton();
    setupSupportDialog();

    document.getElementById('btnDisableAllPlugins').addEventListener('click', () => setVisiblePluginsChecked(false));
    document.getElementById('btnEnableAllPlugins').addEventListener('click', () => setVisiblePluginsChecked(true));
    document.getElementById('txtFilterPlugins').addEventListener('input', filterPlugins);

    document.getElementById('btnAddExcludedSite').addEventListener('click', addExcludedSiteFromInput);
    document.getElementById('txtAddExcludedSite').addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            addExcludedSiteFromInput();
        }
    });

    document.getElementById('btnResetAllBannedImages').addEventListener('click', () => {
        chrome.runtime.sendMessage({ action: 'resetBannedImages' });
        showToast('optResetDone', 'info');
    });

    document.getElementById('btnImportSettings').addEventListener('click', importSettings);
    document.getElementById('btnExportSettings').addEventListener('click', exportSettings);
    document.getElementById('btnCopyExportSettings').addEventListener('click', copyExportSettings);

    loadPlugins();
    chrome.runtime.onMessage.addListener(onMessage);
});
