const factorySettings = {
    extensionEnabled: true,
    theme: 'auto',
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
    clickClosesLockedImage: false,
    zoomSpeed: 1,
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
    searchImageKey: 73,
    searchEngine: 'google',
    pageGalleryKey: 71,
    debug: false
}

// Options whose value is the code of a key or a mouse button.
// The title & the description of each of them are in '_locales': opt<Name>Title and opt<Name>Description.
const actionKeys = ['actionKey', 'toggleKey', 'closeKey', 'hideKey', 'banKey', 'openImageInWindowKey', 'openImageInTabKey', 'lockImageKey',
    'saveImageKey', 'fullZoomKey', 'prevImgKey', 'nextImgKey', 'flipImageKey', 'rotateImageKey', 'copyImageKey', 'copyImageUrlKey',
    'searchImageKey', 'pageGalleryKey'];

// Mouse buttons (negative codes) and keys that have a name instead of a character.
// Names starting with '_' are translated.
const keyNames = {
    '-1': '_keyRightClickHold', '-2': '_keyMiddleClickHold', '-3': '_keyRightClick', '-4': '_keyMiddleClick',
    13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 27: 'Esc', 33: 'Page Up', 34: 'Page Down', 35: 'End', 36: 'Home',
    37: '\u2190', 38: '\u2191', 39: '\u2192', 40: '\u2193', 45: 'Insert', 46: 'Delete', 91: 'Command', 220: '\\'
};

// Return the name of a key or a mouse button
function getKeyName(code) {
    code = parseInt(code);
    if (!code) return chrome.i18n.getMessage('keyNone');
    const name = keyNames[code];
    if (name) return name.startsWith('_') ? chrome.i18n.getMessage(name.substring(1)) : name;
    if (code >= 112 && code <= 123) return 'F' + (code - 111);
    return String.fromCharCode(code);
}

// Websites that find images similar to the one whose url is appended
const searchEngines = {
    google: {name: 'Google Lens', url: 'https://lens.google.com/uploadbyurl?url='},
    bing: {name: 'Bing', url: 'https://www.bing.com/images/search?view=detailv2&iss=sbi&form=SBIVSP&sbisrc=UrlPaste&q=imgurl:'},
    yandex: {name: 'Yandex', url: 'https://yandex.com/images/search?rpt=imageview&url='},
    tineye: {name: 'TinEye', url: 'https://tineye.com/search?url='},
    saucenao: {name: 'SauceNAO', url: 'https://saucenao.com/search.php?url='}
};

// Actions added recently: their default key is given to them only if no other action uses it
const newActionKeys = {searchImageKey: null, pageGalleryKey: null};
function assignNewActionKeys(options) {
    for (const name of Object.keys(newActionKeys)) {
        if (options[name] !== null) continue; // already saved
        const code = factorySettings[name];
        options[name] = actionKeys.some(other => other !== name && options[other] === code) ? 0 : code;
    }
}

// Load options from storage
// Return default values if none exist
async function loadOptions() {
    const options = await optionsStorageGet({...factorySettings, ...newActionKeys, darkMode: null});
    assignNewActionKeys(options);
    // 'darkMode' was replaced by 'theme'
    if (options.darkMode && options.theme === 'auto') options.theme = 'dark';
    delete options.darkMode;
    return options;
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
