// Functions shared by the pages of the extension: popup, options, gallery and viewer

// Translate the page:
// - data-i18n: text of the element
// - data-i18n-placeholder, data-i18n-title, data-i18n-label: placeholder, tooltip & accessible name of the element
function translatePage(root = document) {
    const attributes = {placeholder: 'placeholder', title: 'title', label: 'aria-label'};
    for (const element of root.querySelectorAll('[data-i18n]')) {
        element.textContent = chrome.i18n.getMessage(element.dataset.i18n);
    }
    for (const [name, attribute] of Object.entries(attributes)) {
        for (const element of root.querySelectorAll(`[data-i18n-${name}]`)) {
            element.setAttribute(attribute, chrome.i18n.getMessage(element.getAttribute(`data-i18n-${name}`)));
        }
    }
    document.documentElement.lang = chrome.i18n.getUILanguage();
    if (!document.getElementById('status')) createStatus();
}

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let currentTheme = 'auto';

// theme: 'auto' (same as system), 'light' or 'dark'
function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.dataset.theme = theme === 'dark' || (theme !== 'light' && systemTheme.matches) ? 'dark' : 'light';
}

systemTheme.addEventListener('change', () => applyTheme(currentTheme));
applyTheme('auto'); // until options are loaded

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load ' + src));
        document.head.appendChild(script);
    });
}

// Load hls.js, as it is needed only to play streams
async function loadStreamPlayer() {
    if (typeof playStream === 'function') return;
    await loadScript('../js/hls.js');
    await loadScript('../js/streaming.js');
}

// Display a short message at the bottom of the page
let statusTimeout;
function showStatus(text, isError = false) {
    const status = document.getElementById('status') || createStatus();
    status.className = isError ? 'error' : '';
    status.textContent = text;
    clearTimeout(statusTimeout);
    statusTimeout = setTimeout(() => { status.textContent = ''; }, isError ? 8000 : 4000);
}

// Area of the short messages, created along with the page: screen readers announce only the changes of an area they already know
function createStatus() {
    const status = document.createElement('div');
    status.id = 'status';
    status.setAttribute('role', 'status');
    document.body.appendChild(status);
    return status;
}

// Return the codes of the keys & mouse buttons that can be associated to an action
function getKeyCodes(name) {
    const codes = [0, -1, -2];
    // these actions last as long as the button is held down, so a short click is meaningless
    if (!['actionKey', 'toggleKey', 'fullZoomKey', 'hideKey'].includes(name)) codes.push(-3, -4);
    // Shift+key opens a tab in background
    if (name !== 'openImageInTabKey') codes.push(16);
    codes.push(17, 18, 13);
    if (navigator.userAgent.includes('Macintosh')) codes.push(91);
    for (let code = 65; code <= 90; code++) codes.push(code); // A-Z
    codes.push(220);
    for (let code = 112; code <= 123; code++) codes.push(code); // F1-F12
    codes.push(27, 33, 34, 35, 36, 37, 38, 39, 40, 45, 46);
    return codes;
}

// Return the title or the description of an action
function getActionKeyText(name, suffix) {
    return chrome.i18n.getMessage('opt' + name[0].toUpperCase() + name.substring(1) + suffix);
}

// Create the list of the keys that can be associated to an action
function createKeySelect(name) {
    const select = document.createElement('select');
    select.className = 'key';
    select.id = 'sel' + name[0].toUpperCase() + name.substring(1);
    select.dataset.option = name;
    for (const code of getKeyCodes(name)) {
        select.add(new Option(getKeyName(code), code));
    }
    return select;
}

// Associate a key to an action. A key can't be shared, so it is removed from the action that used it.
// Return the name of this action.
function setActionKey(options, name, code) {
    const previous = code === 0 ? undefined : actionKeys.find(other => other !== name && options[other] === code);
    if (previous) options[previous] = 0;
    options[name] = code;
    return previous;
}

// Tell whether short clicks are used, and whether they are used along with long ones
function updateMouseButtonOptions(options) {
    const used = actionKeys.map(name => options[name]);
    options.rightShortClick = used.includes(-3);
    options.middleShortClick = used.includes(-4);
    options.rightShortClickAndHold = used.includes(-1) && used.includes(-3);
    options.middleShortClickAndHold = used.includes(-2) && used.includes(-4);
}

// Save options, then send them to all pages. Return false if they couldn't be saved.
async function saveOptions(options) {
    updateMouseButtonOptions(options);
    try {
        await optionsStorageSet(options);
    } catch (error) {
        showStatus(chrome.i18n.getMessage('optSaveFailed', [error.message]), true);
        return false;
    }
    chrome.storage.sync.remove('darkMode').catch(() => {}); // replaced by 'theme', which is read first
    await sendOptions(options).catch(error => console.info('[HoverZoom] Failed to send options', error));
    return true;
}
