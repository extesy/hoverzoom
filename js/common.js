const factorySettings = {
    extensionEnabled: true,
    darkMode: false,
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
    toggleKey: 69,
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

// Load options from storage
// Return default values if none exist
async function loadOptions() {
    return await optionsStorageGet(factorySettings);
}

// The banlist of images, videos & audio tracks is an object whose keys are the banned urls. Older code was meant to store it as JSON text.
function readBanlist(value) {
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value);
        } catch {
            value = null;
        }
    }
    return value && typeof value === 'object' ? value : {};
}

// Send options to all tabs and extension pages
// The promise is resolved once the options are sent: the page that sends them may then be closed
async function sendOptions(options) {
    var request = {action: 'optionsChanged', 'options': options};

    // Send options to all tabs
    const tabs = await chrome.tabs.query({url: ['http://*/*', 'https://*/*', 'file:///*']});
    for (const tab of tabs) {
        if (tab.discarded) continue; // options will be loaded along with the page
        chrome.tabs.sendMessage(tab.id, request, function() {
            // Ignore errors that occur when the receiving end doesn't exist
            void chrome.runtime.lastError;
        });
    }

    // Send options to other extension pages
    chrome.runtime.sendMessage(request).catch(() => {}); // there may be none
}

// Paths are compared without their escapes: example.com/café is the same as example.com/caf%C3%A9
function decodePath(path) {
    try {
        return decodeURI(path).toLowerCase();
    } catch {
        return path.toLowerCase();
    }
}

// Return true if the url matches an item of the list of sites:
// - example.com: this domain and its subdomains, so "x.com" doesn't match netflix.com
// - example.com/path: only the pages of this site whose path starts with /path
// - example.*, *.example.com: * stands for any characters
// - example: any domain that contains this word
function isUrlInSite(url, site) {
    site = site.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    const slash = site.indexOf('/');
    let domain = slash === -1 ? site : site.substring(0, slash);
    const path = slash === -1 ? '' : site.substring(slash);
    domain = domain.replace(/:\d*$/, ''); // port, but not the colons of an IPv6 address: [::1]
    if (!domain) return false;

    const {hostname, pathname} = new URL(url);
    if (path.length > 1 && !decodePath(pathname).startsWith(decodePath(path))) return false;

    if (domain.includes('*') || domain.endsWith('.')) {
        const pattern = domain.replace(/\.$/, '.*').replace(/^\*\./, '').split('*').map(part => part.replace(/[^\w-]/g, '\\$&')).join('.*');
        return new RegExp(`(^|\\.)${pattern}$`).test(hostname);
    }
    if (domain.includes('.')) {
        return hostname === domain || hostname.endsWith('.' + domain);
    }
    return hostname.includes(domain);
}

// Return true if the extension must not be used for this url
function isExcludedUrl(url, options) {
    const listed = options.excludedSites.some(site => isUrlInSite(url, site));
    return options.whiteListMode ? !listed : listed;
}

// Return true if the url is part of an excluded site
function isExcludedSite(url) {
    return isExcludedUrl(url, options);
}

function i18n() {
    $('[data-i18n]').each(function(index, element) {
        var elem = $(element);
        elem.text(chrome.i18n.getMessage(elem.attr('data-i18n')));
    });
    $('[data-i18n-placeholder]').each(function(index, element) {
        var elem = $(element);
        elem.attr('placeholder', chrome.i18n.getMessage(elem.attr('data-i18n-placeholder')));
    });
    $('[data-i18n-tooltip]').each(function(index, element) {
        var elem = $(element);
        elem.attr('data-tooltip', chrome.i18n.getMessage(elem.attr('data-i18n-tooltip')));
    });
}

// enable/disable dark mode for Options & Popup
function chkDarkMode() {
    if (options.darkMode) $('body').addClass('darkmode');
    else $('body').removeClass('darkmode');
}

function loadKeys(sel) {
    $('<option value="0">None</option>').appendTo(sel);
    $('<option value="-1">Right Click (Hold)</option>').appendTo(sel);
    $('<option value="-2">Middle Click (Hold)</option>').appendTo(sel);
    if (sel.attr('id') != 'selHideKey' && sel.attr('id') != 'selFullZoomKey' && sel.attr('id') != 'selActionKey' && sel.attr('id') != 'selToggleKey') {
        $('<option value="-3">Right Click</option>').appendTo(sel);
        $('<option value="-4">Middle Click</option>').appendTo(sel);
    }
    if (sel.attr('id') != 'selOpenImageInTabKey')
        $('<option value="16">Shift</option>').appendTo(sel);
    $('<option value="17">Ctrl</option>').appendTo(sel);
    $('<option value="18">Alt</option>').appendTo(sel);
    $('<option value="13">Enter</option>').appendTo(sel);
    if (navigator.appVersion.indexOf('Macintosh') > -1) {
        $('<option value="91">Command</option>').appendTo(sel);
    }
    for (var i = 65; i < 91; i++) {
        $('<option value="' + i + '">&#' + i + ';</option>').appendTo(sel);
    }
    $('<option value="220">\\</option>').appendTo(sel);
    for (var i = 112; i < 124; i++) {
        $('<option value="' + i + '">F' + (i - 111) + '</option>').appendTo(sel);
    }
    $('<option value="27">Escape</option>').appendTo(sel);
    $('<option value="33">Page Up</option>').appendTo(sel);
    $('<option value="34">Page Down</option>').appendTo(sel);
    $('<option value="35">End</option>').appendTo(sel);
    $('<option value="36">Home</option>').appendTo(sel);
    $('<option value="37">Left</option>').appendTo(sel);
    $('<option value="38">Up</option>').appendTo(sel);
    $('<option value="39">Right</option>').appendTo(sel);
    $('<option value="40">Down</option>').appendTo(sel);
    $('<option value="45">Insert</option>').appendTo(sel);
    $('<option value="46">Delete</option>').appendTo(sel);
}
