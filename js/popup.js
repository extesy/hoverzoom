let options,
    siteHostname = null,
    toastTimer = null,
    resetConfirmTimer = null;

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
    }, 2200);
}

function initActionKeys() {
    const table = document.getElementById('tableActionKeys');
    const frag = document.createDocumentFragment();

    actionKeys
        .values()
        .filter(key => isChromiumBased || !chromiumOnly.includes(key))
        .forEach(key => {
            const id = key[0].toUpperCase() + key.substring(1);
            const title = chrome.i18n.getMessage('opt' + id + 'Title');
            const description = chrome.i18n.getMessage('opt' + id + 'Description');

            const tr = document.createElement('tr');
            const tdLabel = document.createElement('td');
            tdLabel.textContent = title;
            if (description) tdLabel.setAttribute('data-tooltip', description);

            const tdSelect = document.createElement('td');
            const sel = document.createElement('select');
            sel.id = 'sel' + id;
            sel.className = 'actionKey';
            loadKeys(sel);
            sel.addEventListener('change', selKeyOnChange);

            tdSelect.appendChild(sel);
            tr.append(tdLabel, tdSelect);
            frag.appendChild(tr);
        });

    table.appendChild(frag);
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

async function saveOptions(msgKey = 'optSaved') {
    if (siteHostname) {
        const idx = options.excludedSites.indexOf(siteHostname);
        const checked = document.getElementById('chkExcludeSite').checked;
        if (checked && idx === -1) {
            options.excludedSites.push(siteHostname);
        } else if (!checked && idx > -1) {
            options.excludedSites.splice(idx, 1);
        }
    }

    actionKeys.forEach(key => {
        const id = key[0].toUpperCase() + key.substring(1);
        const sel = document.getElementById('sel' + id);
        if (sel) options[key] = parseInt(sel.value, 10);
    });
    syncActionKeyFlags();

    await optionsStorageSet(options);
    sendOptions(options);
    showToast(msgKey, 'success');
}

function renderSiteToggle(tab) {
    const siteBar = document.getElementById('siteBar');
    const chk = document.getElementById('chkExcludeSite');
    const toggle = document.getElementById('lblToggle');
    toggle.textContent = '';

    const isHttp = tab && tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://'));
    if (!isHttp) {
        siteHostname = null;
        chk.checked = false;
        chk.disabled = true;
        siteBar.classList.add('is-disabled');
        toggle.textContent = chrome.i18n.getMessage('popUnavailableSite') || 'Not available on this page';
        return;
    }

    siteBar.classList.remove('is-disabled');
    chk.disabled = false;
    siteHostname = new URL(tab.url).hostname;
    if (siteHostname.startsWith('www.')) {
        siteHostname = siteHostname.slice(4);
    }

    const siteMarker = '__HZ_SITE__';
    const msg = chrome.i18n.getMessage(options.whiteListMode ? 'popEnableForSite' : 'popDisableForSite', [siteMarker]);
    const siteElem = document.createElement('span');
    siteElem.id = 'lblSite';
    siteElem.className = options.whiteListMode ? 'enableForSite' : 'disableForSite';
    siteElem.textContent = siteHostname;

    const idx = msg.indexOf(siteMarker);
    if (idx !== -1) {
        toggle.append(
            document.createTextNode(msg.slice(0, idx)),
            siteElem,
            document.createTextNode(msg.slice(idx + siteMarker.length))
        );
    } else {
        toggle.append(document.createTextNode(msg ? msg + ' ' : ''), siteElem);
    }

    chk.checked = options.whiteListMode ? !isExcludedSite(tab.url) : isExcludedSite(tab.url);
}

function applyOptionsToUI() {
    applyTheme(options);

    chrome.tabs.query({ active: true, currentWindow: true }, tabArr => {
        renderSiteToggle(tabArr && tabArr[0]);
    });

    actionKeys.forEach(key => {
        const id = key[0].toUpperCase() + key.substring(1);
        const sel = document.getElementById('sel' + id);
        if (sel) sel.value = String(options[key]);
    });
    syncActionKeyFlags();
}

async function selKeyOnChange(event) {
    const noneKey = '0';
    const currSel = event.target;
    if (currSel.value !== noneKey) {
        document.querySelectorAll('.actionKey').forEach(sel => {
            if (sel !== currSel && sel.value === currSel.value) {
                sel.value = noneKey;
            }
        });
    }
    await saveOptions();
}

function setupResetButton() {
    const btn = document.getElementById('btnReset');
    const label = btn.querySelector('span');

    function revert() {
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = null;
        btn.classList.remove('is-confirming');
        label.textContent = chrome.i18n.getMessage('optButtonReset');
    }

    btn.addEventListener('click', async () => {
        if (!btn.classList.contains('is-confirming')) {
            btn.classList.add('is-confirming');
            label.textContent = chrome.i18n.getMessage('optButtonResetConfirm');
            resetConfirmTimer = setTimeout(revert, 4000);
            return;
        }
        revert();
        if (siteHostname) {
            const idx = options.excludedSites.indexOf(siteHostname);
            if (idx > -1) options.excludedSites.splice(idx, 1);
        }
        actionKeys.forEach(key => {
            options[key] = factorySettings[key];
        });
        applyOptionsToUI();
        syncActionKeyFlags();
        await optionsStorageSet(options);
        sendOptions(options);
        showToast('optResetDone', 'info');
    });
}

async function openOptionsPage(hash = '') {
    const baseUrl = chrome.runtime.getURL('html/options.html');
    const url = hash ? `${baseUrl}${hash}` : baseUrl;
    try {
        const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
        if (tabs.length > 0) {
            const tab = tabs[0];
            const updateProps = hash ? { url, active: true } : { active: true };
            await chrome.tabs.update(tab.id, updateProps);
            if (tab.windowId !== undefined) {
                await chrome.windows.update(tab.windowId, { focused: true });
            }
        } else {
            await chrome.tabs.create({ url });
        }
    } catch {
        await chrome.tabs.create({ url });
    } finally {
        window.close();
    }
}

function bindFooterLink(id, hash = '') {
    const link = document.getElementById(id);
    if (!link) return;
    link.addEventListener('click', event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openOptionsPage(hash);
    });
}

function onMessage(message) {
    if (message.action === 'optionsChanged' && message.options) {
        options = message.options;
        applyOptionsToUI();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    initTooltips();
    initActionKeys();
    i18n();
    options = await loadOptions();
    applyOptionsToUI();

    document.getElementById('chkExcludeSite').addEventListener('change', () => saveOptions());
    setupResetButton();
    bindFooterLink('aMoreOptions');
    bindFooterLink('aSupport', '#support');
    chrome.runtime.onMessage.addListener(onMessage);
});
