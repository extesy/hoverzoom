const factorySettings = {
    extensionEnabled: true,
    darkMode: false,
    theme: '',
    zoomFactor: 1,
    maxWidth: 0,
    maxHeight: 0,
    zoomVideos: true,
    videoPositionStep: 10,
    muteVideos: false,
    videoTimestamp: false,
    videoPlaybackProgress: false,
    videoVolume: 0.25,
    playAudio: false,
    audioVolume: 0.25,
    mouseClickHoldTime: 250,
    scrollWheelCooldown: 0,
    lockImageZoomFactorEnabled: true,
    lockImageZoomDefaultEnabled: false,
    pageActionEnabled: true,
    showHighRes: true,
    galleriesMouseWheel: true,
    galleriesLoopEnabled: true,
    disableMouseWheelForVideo: false,
    alwaysPreload: false,
    displayDelay: 100,
    displayDelayVideo: 500,
    fadeDuration: 200,
    excludedSites: [],
    whiteListMode: false,
    picturesOpacity: 1,
    showWhileLoading: true,
    mouseUnderlap: true,
    hideMouseCursor: false,
    hideMouseCursorDelay: 500,
    filterNSFW: false,
    enableGalleries: true,
    enableNoFocusMsg: false,
    viewerShadowEnabled: true,
    captionDetailShadowEnabled: true,
    ambilightEnabled: false,
    ambilightHaloSize: 0.1,
    ambilightBackgroundOpacity: 0.9,
    disabledPlugins: [],
    imagePaddingSize: 10,
    fullZoomHidesDetailsCaptions: false,
    statusBarOverlap: false,
    hScrollBarOverlap: false,
    centerImages: false,
    autoLockImages: false,
    frameBackgroundColor: "#ffffff",
    frameThickness: 4,
    belowPositionOffset: 0,
    belowPositionOffsetUnit: 'percent',
    abovePositionOffset: 0,
    abovePositionOffsetUnit: 'percent',
    captionOpacity: 1,
    detailsOpacity: 1,
    useClipboardNameWhenSaving: false,
    displayImageLoader: false,
    enlargementThresholdEnabled: true,
    enlargementThreshold: 2,
    displayedSizeThresholdEnabled: true,
    displayedSizeThreshold: 300,
    zoomedSizeThresholdEnabled: true,
    zoomedSizeThreshold: 100,
    downloadFolder: '',
    addDownloadOrigin: false,
    addDownloadSize: false,
    addDownloadDuration: false,
    addDownloadIndex: false,
    addDownloadCaption: false,
    replaceOriginalFilename: false,
    downloadFilename: '',
    useSeparateTabOrWindowForUnloadableUrlsEnabled: false,
    useSeparateTabOrWindowForUnloadableUrls: 'window',
    captionLocation: 'below',
    detailsLocation: 'none',
    showDetailFilename: true,
    showDetailHost: true,
    showDetailLastModified: true,
    showDetailExtension: true,
    showDetailContentLength: true,
    showDetailDuration: true,
    showDetailScale: true,
    showDetailRatio: true,
    showDetailDimensions: true,
    rightShortClickAndHold: false,
    middleShortClickAndHold: false,
    rightShortClick: false,
    middleShortClick: false,
    fontSize: 11,
    fontOutline: false,
    actionKey: 0,
    toggleKey: 0,
    fullZoomKey: 90,
    copyImageKey: 67,
    copyImageUrlKey: 85,
    hideKey: 88,
    banKey: 66,
    openImageInWindowKey: 87,
    openImageInTabKey: 84,
    lockImageKey: 76,
    saveImageKey: 83,
    prevImgKey: 37,
    nextImgKey: 39,
    flipImageKey: 70,
    rotateImageKey: 82,
    closeKey: 27,
    debug: false
}

// Load options from synced storage
// Return default values if none exist
async function loadOptions() {
    return await optionsStorageGet(factorySettings);
}

// Send options to all tabs and extension pages
function sendOptions(options) {
    var request = {action: 'optionsChanged', 'options': options};

    // Send options to all tabs
    chrome.windows.getAll(null, function (windows) {
        for (var i = 0; i < windows.length; i++) {
            chrome.tabs.query({active: true, windowId: windows[i].id}, function (tabs) {
                for (var j = 0; j < tabs.length; j++) {
                    const tab = tabs[j];
                    if (tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://'))) {
                        chrome.tabs.sendMessage(tab.id, request, function(response) {
                            // Ignore errors that occur when the receiving end doesn't exist
                            let lastError = chrome.runtime.lastError;
                        });
                    }
                }
            });
        }
    });

    // Send options to other extension pages
    chrome.runtime.sendMessage(request);
}

// Return true if the url is part of an excluded site
function isExcludedSite(link) {
    let linkHostname = new URL(link)['hostname'];
    let excluded = !options.whiteListMode;
    for (let i = 0; i < options.excludedSites.length; i++) {

        // check if excluded site is included in link hostname
        // e.g:
        // link hostname = www.tiktok.com
        // excluded site = tiktok
        // => link excluded
        let es = options.excludedSites[i];
        if (linkHostname.indexOf(es) != -1) return excluded;
    }
    return !excluded;
}

function resolveTheme(opts) {
    const theme = opts && opts.theme;
    if (theme === 'system' || theme === 'light' || theme === 'dark') return theme;
    return opts && opts.darkMode ? 'dark' : 'system';
}

function applyTheme(opts) {
    const theme = resolveTheme(opts);
    if (theme === 'light' || theme === 'dark') {
        document.documentElement.dataset.theme = theme;
    } else {
        delete document.documentElement.dataset.theme;
    }
}

function i18n() {
    document.querySelectorAll('[data-i18n]').forEach(elem => {
        const msg = chrome.i18n.getMessage(elem.getAttribute('data-i18n'));
        if (msg) elem.textContent = msg;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(elem => {
        const msg = chrome.i18n.getMessage(elem.getAttribute('data-i18n-placeholder'));
        if (msg) elem.setAttribute('placeholder', msg);
    });
    document.querySelectorAll('[data-i18n-tooltip]').forEach(elem => {
        const msg = chrome.i18n.getMessage(elem.getAttribute('data-i18n-tooltip'));
        if (msg) elem.setAttribute('data-tooltip', msg);
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach(elem => {
        const msg = chrome.i18n.getMessage(elem.getAttribute('data-i18n-aria-label'));
        if (msg) elem.setAttribute('aria-label', msg);
    });
}

// Viewport-clamped floating tooltip for [data-tooltip] elements (never clips inside overflow containers)
function initTooltips() {
    if (document.getElementById('hzTooltip')) return;
    const tip = document.createElement('div');
    tip.id = 'hzTooltip';
    tip.className = 'hz-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.appendChild(tip);

    let activeEl = null;
    let showTimer = null;

    function hide() {
        clearTimeout(showTimer);
        showTimer = null;
        activeEl = null;
        tip.hidden = true;
    }

    function show(el) {
        const text = el.getAttribute('data-tooltip');
        if (!text) return;
        activeEl = el;
        tip.textContent = text;
        tip.style.left = '0px';
        tip.style.top = '0px';
        tip.hidden = false;

        const rect = el.getBoundingClientRect();
        const tipRect = tip.getBoundingClientRect();
        const margin = 8;

        let top = rect.top - tipRect.height - margin;
        if (top < margin) {
            top = rect.bottom + margin;
        }
        if (top + tipRect.height > window.innerHeight - margin) {
            top = Math.max(margin, window.innerHeight - tipRect.height - margin);
        }

        let left = rect.left + (rect.width - tipRect.width) / 2;
        left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

        tip.style.top = `${Math.round(top)}px`;
        tip.style.left = `${Math.round(left)}px`;
    }

    document.addEventListener('mouseover', event => {
        const target = event.target.closest?.('[data-tooltip]');
        if (!target || target === activeEl) return;
        clearTimeout(showTimer);
        showTimer = setTimeout(() => show(target), 160);
    });

    document.addEventListener('mouseout', event => {
        const target = event.target.closest?.('[data-tooltip]');
        if (!target) return;
        const related = event.relatedTarget?.closest?.('[data-tooltip]');
        if (related !== target) hide();
    });

    document.addEventListener('focusin', event => {
        const target = event.target.closest?.('[data-tooltip]');
        if (!target) return;
        clearTimeout(showTimer);
        show(target);
    });

    document.addEventListener('focusout', event => {
        if (event.target.closest?.('[data-tooltip]')) hide();
    });

    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') hide();
    });
}

// enable/disable dark mode for Options & Popup (legacy wrapper)
function chkDarkMode() {
    applyTheme(typeof options !== 'undefined' ? options : null);
}

function loadKeys(sel) {
    if (sel && !sel.nodeType && sel[0]) sel = sel[0];
    if (!sel) return;

    const id = sel.id;
    const isMac = /Mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');
    const frag = document.createDocumentFragment();
    const add = (label, value) => frag.appendChild(new Option(label, value));

    add('None', '0');
    add('Right Click (Hold)', '-1');
    add('Middle Click (Hold)', '-2');
    if (id !== 'selHideKey' && id !== 'selFullZoomKey' && id !== 'selActionKey' && id !== 'selToggleKey') {
        add('Right Click', '-3');
        add('Middle Click', '-4');
    }
    if (id !== 'selOpenImageInTabKey') {
        add('Shift', '16');
    }
    add('Ctrl', '17');
    add('Alt', '18');
    add('Enter', '13');
    if (isMac) {
        add('Command', '91');
    }
    for (let i = 65; i < 91; i++) {
        add(String.fromCharCode(i), String(i));
    }
    add('\\', '220');
    for (let i = 112; i < 124; i++) {
        add('F' + (i - 111), String(i));
    }
    add('Escape', '27');
    add('Page Up', '33');
    add('Page Down', '34');
    add('End', '35');
    add('Home', '36');
    add('Left', '37');
    add('Up', '38');
    add('Right', '39');
    add('Down', '40');
    add('Insert', '45');
    add('Delete', '46');

    sel.appendChild(frag);
}
