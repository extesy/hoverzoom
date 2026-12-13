if ('function' === typeof importScripts) {
    importScripts('tools.js');
    importScripts('common.js');
}

let options;

function cLog(msg) {
    if (options.debug && msg) {
        console.log(msg);
    }
}

// Performs an ajax request
async function ajaxRequest(request, sendResponse) {
    const response = request.response;
    const method = request.method;
    const filename = request.filename;
    const conflictAction = request.conflictAction;

    // Prepare fetch options
    const fetchOptions = {
        method: request.method,
        headers: {},
        body: request.data
    };

    // plugins may need the user's session cookies of the requested host
    if (request.credentials) {
        fetchOptions.credentials = request.credentials;
    }

    for (let i in request.headers) {
        fetchOptions.headers[request.headers[i].header] = request.headers[i].value;
    }

    try {
        const fetchResponse = await fetch(request.url, fetchOptions);

        if (fetchResponse.ok) {
            if (method === 'HEAD') {
                const headers = {};
                fetchResponse.headers.forEach((value, key) => {
                    headers[key] = value;
                });
                sendResponse({url: request.url, headers: headers});
            } else {
                switch (response) {
                    /**
                     * direct URL download through Chrome API might be prohibited (e.g: Pixiv)
                     * workaround:
                     * 1. obtain ArrayBuffer from XHR request (GET URL)
                     * 2. create Blob from ArrayBuffer
                     * 3. download Blob URL through Chrome API
                     */
                    case 'DOWNLOAD':
                        const arrayBuffer = await fetchResponse.arrayBuffer();
                        const contentType = fetchResponse.headers.get('content-type') || 'application/octet-stream';
                        const blobBin = new Blob([arrayBuffer], { type: contentType }); 
                        
                        // For ajax-based image loading, Firefox needs an Object URL, Chrome needs a Data URI
                        const blobUrl = isChromiumBased ? await blobToDataURI(blobBin) : URL.createObjectURL(blobBin);
                        downloadFile(blobUrl, filename, conflictAction, sendResponse);
                        break;
                    case 'URL':
                        sendResponse(fetchResponse.url);
                        break;
                    default:
                        const text = await fetchResponse.text();
                        sendResponse(text);
                }
            }
        } else {
            sendResponse(null);
        }
    } catch (error) {
        cLog(error);
        sendResponse(null);
    }
}

function blobToDataURI(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            resolve(reader.result); // reader.result contains the Data URI
        };
        reader.onerror = (error) => {
            reject(error);
        };
        // Read the Blob as a Data URI (Base64 encoded)
        reader.readAsDataURL(blob);
    });
}

function downloadFile(url, filename, conflictAction, sendResponse) {
    cLog('downloadFile: ' + url);
    let currentId;
    chrome.downloads.onChanged.addListener(onChanged);
    chrome.downloads.download({url, filename, conflictAction}, id => {
        currentId = id;
        if (chrome.runtime.lastError) {
            // download didn't even start
            cLog(chrome.runtime.lastError.message);
            chrome.downloads.onChanged.removeListener(onChanged);
            try {
                URL.revokeObjectURL(url); // remove blob
            } catch {}
            sendResponse(true);
        }
    });

    function onChanged(delta) {
        if (!delta) return;
        cLog('onChanged: ' + delta.id);
        if (delta.id !== currentId) return;
        if (delta.state && delta.state.current !== 'in_progress') {
            cLog('onChanged delta.state: ' + delta.state);
            chrome.downloads.onChanged.removeListener(onChanged);
            try {
                URL.revokeObjectURL(url); // remove blob
            } catch {}
            // call callback only if download failed
            if (delta.state.current !== 'complete') {
                cLog('onChanged delta.error: ' + delta.error);
                // call callback iff download failed & user did NOT cancel
                if (delta.error.current !== 'USER_CANCELED') {
                    sendResponse(true);
                }
            }
        }
    }
}

let lastGalleryTime = 0; // see 'openPageGallery'

async function onMessage(message, sender, sendResponse) {
    // if the options can't be read, the last ones read are kept: the viewer can still be closed, a stream still played...
    options = await loadOptions().catch(() => options || {...factorySettings});
    switch (message.action) {
        case 'downloadFileBlob':
            cLog('downloadFileBlob: ' + message);
            await ajaxRequest({
                method: 'GET',
                response: 'DOWNLOAD',
                url: message.url,
                filename: message.filename,
                conflictAction: message.conflictAction,
                headers: message.headers
            }, sendResponse);
            break;
        case 'downloadFile':
            cLog('downloadFile: ' + message);
            downloadFile(message.url, message.filename, message.conflictAction, sendResponse);
            break;
        case 'ajaxGet':
            await ajaxRequest({
                method: 'GET',
                response: message.response,
                url: message.url,
                headers: message.headers,
                credentials: message.credentials
            }, sendResponse);
            break;
        case 'getPermissionsContains':
            chrome.permissions.contains({permissions: message.permissions}, function(granted) {
                sendResponse(granted);
            });
            break;
        case 'ajaxGetHeaders':
            await ajaxRequest({
                method: 'HEAD',
                response: message.response,
                url: message.url
            }, sendResponse);
            break;
        case 'ajaxRequest':
            await ajaxRequest(message, sendResponse);
            break;
        case 'showPageAction':
            // Firefox url is located at sender.url, copy sender.url to sender.tab.url
            if (!sender.tab.url && sender.url)
                sender.tab.url = sender.url
            showPageAction(sender.tab, message.enabled);
            sendResponse();
            break;
        case 'addUrlToHistory':
            chrome.permissions.contains({permissions: ['history']}, function(granted) {
                if (granted) {
                    chrome.history.addUrl({url:message.url});
                }
            });
            break;
        case 'getOptions':
            sendResponse(options);
            break;
        case 'setItem':
            const items = {};
            items[message.id] = message.data;
            await sessionStorageSet(items);
            break;
        case 'getItem':
            sendResponse((await sessionStorageGet(message.id))[message.id]);
            break;
        case 'removeItem':
            await sessionStorageRemove(message.id);
            break;
        case 'openViewWindow': {
            const window = await chrome.windows.create(message.createData).catch(() => {
                // the position is refused by the browser if most of the window would be outside of the screen
                const {top, left, ...createData} = message.createData;
                return chrome.windows.create(createData);
            });
            runWhenLoaded(window.tabs[0].id, message.createData.url, 'js/viewWindow.js');
            break;
        }
        case 'openViewTab': {
            const tab = await chrome.tabs.create({...message.createData, index: sender.tab.index + 1, windowId: sender.tab.windowId, openerTabId: sender.tab.id})
                // tabs can't be added to the current window if it is a popup
                .catch(() => chrome.tabs.create(message.createData));
            runWhenLoaded(tab.id, message.createData.url, 'js/viewTab.js');
            break;
        }
        case 'openTab':
            await chrome.tabs.create({url: message.url, index: sender.tab.index + 1, windowId: sender.tab.windowId, openerTabId: sender.tab.id})
                .catch(() => chrome.tabs.create({url: message.url}));
            break;
        case 'updateViewWindow':
            await chrome.windows.update(sender.tab.windowId, message.updateData).catch(cLog);
            break;
        case 'closeView':
            await chrome.tabs.remove(sender.tab.id);
            break;
        case 'openPageGallery': {
            // data is kept until the browser is closed, so that the page can be reloaded
            // two galleries requested in the same millisecond get different ids
            const id = 'gallery' + (lastGalleryTime = Math.max(Date.now(), lastGalleryTime + 1));
            const galleries = Object.keys(await sessionStorageGet(null)).filter(key => /^gallery\d+$/.test(key)).sort();
            await sessionStorageRemove(galleries.slice(0, -4));
            await sessionStorageSet({[id]: {title: sender.tab.title, url: sender.tab.url, items: message.items}});
            const url = chrome.runtime.getURL('html/gallery.html') + '#' + id;
            // tabs can't be added to the current window if it is a popup
            await chrome.tabs.create({url, index: sender.tab.index + 1, windowId: sender.tab.windowId, openerTabId: sender.tab.id}).catch(() => chrome.tabs.create({url}));
            break;
        }
        case 'loadStreaming':
            // hls.js is big and rarely needed, so it isn't part of the content scripts
            try {
                await chrome.scripting.executeScript({
                    target: {tabId: sender.tab.id, frameIds: [sender.frameId]},
                    files: ['js/hls.js', 'js/streaming.js']
                });
                sendResponse(true);
            } catch (error) {
                cLog(error);
                sendResponse(false);
            }
            break;
        case 'banImage':
            await banImage(message);
            break;
        case 'resetBannedImages':
            try {
                await resetBannedImages();
                sendResponse(true);
            } catch (error) {
                cLog(error);
                sendResponse(false);
            }
            break;
    }
}

// Run a script in a new tab once its content is loaded.
// Pages of the extension have their own scripts.
function runWhenLoaded(tabId, url, file) {
    if (url.startsWith(chrome.runtime.getURL(''))) return;

    function onUpdated(updatedTabId, changeInfo, tab) {
        if (updatedTabId === tabId && changeInfo.status === 'complete' && tab.url !== 'about:blank') run();
    }
    function onRemoved(removedTabId) {
        if (removedTabId === tabId) removeListeners();
    }
    function removeListeners() {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        chrome.tabs.onRemoved.removeListener(onRemoved);
    }
    function run() {
        if (!chrome.tabs.onUpdated.hasListener(onUpdated)) return; // already done
        removeListeners();
        chrome.scripting.executeScript({target: {tabId}, files: [file]}).catch(cLog); // not allowed in all pages
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);

    // the content may have been loaded before the listeners were added
    // (its address may have changed, when the server redirected it)
    chrome.tabs.get(tabId).then(tab => { if (tab.status === 'complete' && tab.url && tab.url !== 'about:blank') run(); }, cLog);
}

// enabled: whether the extension is enabled in the page, which may differ from the saved setting (see 'toggleExtension')
function showPageAction(tab, enabled = options.extensionEnabled) {
    if (!tab) {
        return;
    }
    if (!enabled || isExcludedSite(tab.url)) {
        chrome.action.setIcon({tabId: tab.id, path: '../images/icon19d.png'});
    } else {
        chrome.action.setIcon({tabId: tab.id, path: '../images/icon19e.png'});
    }
 }

// The banlist is modified by one change at a time, so that changes made by several pages at the same time are all kept
let banlistChange = Promise.resolve();
function changeBanlist(change) {
    const result = banlistChange.then(change);
    banlistChange = result.catch(cLog);
    return result;
}

// Add url of image, video or audio track to the banlist, so it will not be zoomed again.
function banImage(message) {
    const url = message.url;
    if (!url) return;

    return changeBanlist(async () => {
        // urls are stored in local storage so they are shared by all pages & will survive browser restart
        const bannedUrls = readBanlist((await localStorageGet('HoverZoomBannedUrls')).HoverZoomBannedUrls);
        bannedUrls[url] = { 'location' : message.location };
        await localStorageSet({'HoverZoomBannedUrls': bannedUrls});
    });
}

// clear list of banned image, video or audio track urls
function resetBannedImages() {
    return changeBanlist(() => chrome.storage.local.remove('HoverZoomBannedUrls'));
}

// Bind events, has to be a top-level command in service worker
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    onMessage(request, sender, sendResponse);
    return true;
});

// https://stackoverflow.com/questions/66618136/persistent-service-worker-in-chrome-extension
const keepAlive = () => setInterval(chrome.runtime.getPlatformInfo, 20e3);
chrome.runtime.onStartup.addListener(keepAlive);
keepAlive();
