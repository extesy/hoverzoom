// Options page

// Options displayed in each page. Adding one requires:
// - its default value: 'factorySettings' in common.js
// - its texts in _locales/en/messages.json: opt<Name> and opt<Name>Tooltip (optional)
// - an item in this list. The control depends on the type of the default value: switch, number or text.
//
// Properties of items:
// - name: name of the option
// - label, help: names of the texts, if different from the ones above
// - type: 'color' or 'key'
// - choices: {value: text}, displays a list
// - min, max, step, unit: for numbers. The displayed value is the stored one multiplied by 'scale'.
// - range: also displays a slider
// - clean: function that removes invalid characters from a text
// - dependsOn: option that must be enabled for this one to be used
// - extra: second option displayed in the same row. If the first one is a switch, it must be enabled.
// - checks: options displayed together in the same row
// - permission: optional permission of the browser, requested when the switch is turned on
// - button, action: text of a button, and function that it runs
// - note: text only
// - template: id of a template in options.html
const percent = {min: 0, max: 100, scale: 100, unit: 'optOpacityUnitName', range: true},
    seconds = {min: 0, max: 60, step: 0.1, scale: 0.001, unit: 'optDurationUnitName'},
    offsetUnits = {pixel: 'optBelowPositionOffsetUnitPixel', percent: 'optBelowPositionOffsetUnitPercent'};

const optionPages = {
    general: [
        {options: [
            {name: 'extensionEnabled'},
            {name: 'theme', choices: {auto: 'optThemeAuto', light: 'optThemeLight', dark: 'optThemeDark'}}
        ]},
        {title: 'optSectionView', options: [
            {name: 'zoomFactor', min: 1, max: 100, step: 0.1, unit: 'optZoomFactorUnitName'},
            {name: 'maxWidth', min: 0, unit: 'optMaxSizeUnitName'},
            {name: 'maxHeight', min: 0, unit: 'optMaxSizeUnitName'},
            {name: 'showHighRes'},
            {name: 'showWhileLoading'},
            {name: 'mouseUnderlap'},
            {name: 'centerImages'},
            {name: 'autoLockImages'},
            {name: 'statusBarOverlap'},
            {name: 'hScrollBarOverlap'},
            {name: 'pageActionEnabled'},
            {name: 'useSeparateTabOrWindowForUnloadableUrlsEnabled', label: 'optUseSeparateTabOrWindowForUnloadableUrls', extra: {
                name: 'useSeparateTabOrWindowForUnloadableUrls',
                choices: {tab: 'optUseSeparateTabForUnloadableUrls', window: 'optUseSeparateWindowForUnloadableUrls'}
            }}
        ]},
        {title: 'optSectionLockedImages', options: [
            {name: 'lockImageZoomFactorEnabled'},
            {name: 'lockImageZoomDefaultEnabled'},
            {name: 'clickClosesLockedImage'},
            {name: 'zoomSpeed', min: 0.1, max: 5, step: 0.1, unit: 'optZoomSpeedUnitName', range: true},
            {template: 'zoomSpeedHelp'}
        ]},
        {title: 'optSectionAlbums', options: [
            {name: 'enableGalleries'},
            {name: 'galleriesMouseWheel', dependsOn: 'enableGalleries'},
            {name: 'galleriesLoopEnabled', dependsOn: 'enableGalleries'}
        ]},
        {title: 'optSectionDelays', options: [
            {name: 'displayDelay', ...seconds},
            {name: 'displayDelayVideo', ...seconds},
            {name: 'fadeDuration', ...seconds},
            {name: 'hideMouseCursor', extra: {name: 'hideMouseCursorDelay', ...seconds}},
            {name: 'mouseClickHoldTime', min: 150, max: 500, step: 10, unit: 'optClickHoldTimeUnit', range: true},
            {name: 'scrollWheelCooldown', min: 0, max: 1000, step: 50, unit: 'optScrollWheelCooldownUnit', range: true}
        ]}
    ],
    appearance: [
        {title: 'optSectionFrame', options: [
            {name: 'frameBackgroundColor', type: 'color'},
            {name: 'frameThickness', min: 0, max: 10, unit: 'optFrameThicknessUnitName', range: true},
            {name: 'imagePaddingSize', min: 0, max: 12, unit: 'optImagePaddingSizeUnitName', range: true},
            {name: 'picturesOpacity', ...percent},
            {name: 'viewerShadowEnabled', label: 'optEnableViewerShadow'},
            {name: 'ambilightEnabled', label: 'optEnableAmbilight'},
            {name: 'ambilightHaloSize', ...percent, dependsOn: 'ambilightEnabled'},
            {name: 'ambilightBackgroundOpacity', ...percent, dependsOn: 'ambilightEnabled'}
        ]},
        {title: 'optSectionText', options: [
            {name: 'captionLocation', choices: {above: 'optCaptionLocationAbove', below: 'optCaptionLocationBelow', none: 'optCaptionLocationNone'}},
            {name: 'detailsLocation', choices: {above: 'optDetailsLocationAbove', below: 'optDetailsLocationBelow', none: 'optDetailsLocationNone'}},
            {label: 'optTitleBoxDetails', help: 'optDetailsSelectorTooltip', checks: [
                'showDetailFilename', 'showDetailHost', 'showDetailLastModified', 'showDetailExtension', 'showDetailContentLength',
                'showDetailDuration', 'showDetailScale', 'showDetailRatio', 'showDetailDimensions'
            ]},
            {name: 'fontSize', min: 8, max: 20, unit: 'optFontSizeUnitName', range: true},
            {name: 'fontOutline'},
            {name: 'captionDetailShadowEnabled', label: 'optEnableCaptionDetailShadow'},
            {name: 'captionOpacity', ...percent},
            {name: 'detailsOpacity', ...percent},
            {name: 'fullZoomHidesDetailsCaptions'},
            {name: 'abovePositionOffset', step: 0.1, extra: {name: 'abovePositionOffsetUnit', choices: offsetUnits}},
            {name: 'belowPositionOffset', step: 0.1, extra: {name: 'belowPositionOffsetUnit', choices: offsetUnits}}
        ]}
    ],
    media: [
        {title: 'optSectionVideo', options: [
            {name: 'zoomVideos'},
            {name: 'muteVideos', dependsOn: 'zoomVideos'},
            {name: 'videoVolume', ...percent, dependsOn: 'zoomVideos'},
            {name: 'videoTimestamp', dependsOn: 'zoomVideos'},
            {name: 'videoPlaybackProgress', dependsOn: 'zoomVideos'},
            {name: 'videoPositionStep', min: 1, max: 100, unit: 'optVideoPositionStepUnitName', dependsOn: 'zoomVideos'},
            {name: 'disableMouseWheelForVideo', dependsOn: 'zoomVideos'}
        ]},
        {title: 'optSectionAudio', options: [
            {name: 'playAudio'},
            {name: 'audioVolume', ...percent, dependsOn: 'playAudio'}
        ]}
    ],
    keys: [
        {options: [
            {note: 'optKeysHint'},
            ...actionKeys.map(name => ({name, type: 'key', label: getOptionMessage(name) + 'Title', help: getOptionMessage(name) + 'Description'}))
        ]},
        {options: [
            {name: 'searchEngine', choices: searchEngines}
        ]}
    ],
    saving: [
        {options: [
            {permission: 'downloads', label: 'optAllowMediaSaving'},
            {name: 'downloadFolder', clean: cleanFolder},
            {name: 'useClipboardNameWhenSaving'},
            {name: 'replaceOriginalFilename', label: 'optDownloadReplaceOriginalFilename', extra: {
                name: 'downloadFilename', placeholder: 'optDownloadReplaceOriginalFilenamePlaceholder', clean: cleanFilename
            }},
            {label: 'optRenameDownloads', help: 'optRenameDownloadsTooltip', checks: [
                'addDownloadOrigin', 'addDownloadSize', 'addDownloadDuration', 'addDownloadIndex', 'addDownloadCaption'
            ]}
        ]}
    ],
    sites: [
        {options: [
            {name: 'whiteListMode'}
        ]}
    ],
    advanced: [
        {title: 'optSectionAdvanced', options: [
            {permission: 'history', label: 'optAddToHistory'},
            {name: 'alwaysPreload'},
            {name: 'filterNSFW'},
            {name: 'displayImageLoader'},
            {name: 'enableNoFocusMsg'},
            {label: 'optResetAllBannedImages', button: 'optButtonResetAllBannedImages', action: resetBannedImages}
        ]},
        {title: 'optSectionTroubleshooting', options: [
            {name: 'debug', label: 'optEnableDebug'},
            // only if settings of an old version were kept by the browser
            ...(localStorage.options ? [{label: 'optMigrateOldSettings', button: 'optButtonMigrateOldSettings', action: migrateOldSettings}] : [])
        ]}
    ]
};

const controls = []; // controls of all options: {item, elements, row}

let savedOptions, // last saved values
    options; // values displayed in the page

// Texts

function getText(message, ...substitutions) {
    return chrome.i18n.getMessage(message, substitutions);
}

// Name of the text that describes an option
function getOptionMessage(name) {
    return 'opt' + name[0].toUpperCase() + name.substring(1);
}

// Remove characters that are forbidden in the name of a folder, and clean slashes
function cleanFolder(value) {
    const names = value.replace(/[!*:?"<>|]/g, '').split(/[/\\]/).map(name => name.trim()).filter(Boolean);
    return names.map(name => name + '/').join('');
}

// Remove characters that are forbidden in the name of a file
function cleanFilename(value) {
    return value.replace(/[!*:?"<>|/\\]/g, '').trim();
}

// Creation of the page

function createElement(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function createInput(type, properties) {
    return Object.assign(document.createElement('input'), {type}, properties);
}

function createButton(text, action) {
    const button = createElement('button', 'btn', text);
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
}

// Return the controls of an option. The last one is associated to the label.
function createControls(item) {
    const {name, type, choices, range} = item;
    if (type === 'key') return [createKeySelect(name)];
    if (type === 'color') return [createInput('color')];
    if (choices) {
        const select = document.createElement('select');
        for (const [value, text] of Object.entries(choices)) select.add(new Option(text.name || getText(text), value));
        return [select];
    }
    switch (typeof factorySettings[name]) {
        case 'boolean':
            return [createInput('checkbox', {className: 'switch'})];
        case 'number': {
            const {min = '', max = '', step = 1} = item;
            const number = createInput('number', {min, max, step});
            return range ? [createInput('range', {min, max, step, tabIndex: -1}), number] : [number];
        }
        default:
            return [createInput('text', {placeholder: getText(item.placeholder || getOptionMessage(name) + 'Placeholder'), spellcheck: false})];
    }
}

function createRow(item) {
    if (item.note) return createElement('p', 'note', getText(item.note));
    if (item.template) {
        const content = document.getElementById(item.template).content.cloneNode(true);
        translatePage(content);
        return content;
    }

    const message = item.label || getOptionMessage(item.name);
    const label = getText(message).replace(/\s*[:：]\s*$/, '');
    const help = getText(item.help || message + 'Tooltip');
    const row = createElement('div', 'option');
    const text = createElement(item.checks || item.button ? 'div' : 'label', 'text', label);
    const area = createElement('div', item.checks ? 'checks' : 'controls');
    if (help && help !== label) text.append(createElement('span', 'help', help));
    row.append(text, area);
    if (item.checks) row.classList.add('wrap');
    if (item.dependsOn) row.classList.add('sub');

    if (item.checks) {
        for (const name of item.checks) {
            const check = createElement('label', 'check');
            const checkbox = createInput('checkbox');
            check.title = getText(getOptionMessage(name) + 'Tooltip');
            check.append(checkbox, getText(getOptionMessage(name)));
            area.append(check);
            controls.push({item: {name}, elements: [checkbox], row: check});
        }
    } else if (item.button) {
        area.append(createButton(getText(item.button), item.action));
    } else if (item.permission) {
        const checkbox = createInput('checkbox', {className: 'switch', id: 'permission-' + item.permission});
        text.htmlFor = checkbox.id;
        initPermission(checkbox, item.permission);
        area.append(checkbox);
    } else {
        const isSwitch = typeof factorySettings[item.name] === 'boolean';
        for (const option of [item, item.extra].filter(Boolean)) {
            const elements = createControls(option);
            elements.forEach(element => element.setAttribute('aria-label', label));
            controls.push({item: option === item || !isSwitch ? option : {...option, dependsOn: item.name}, elements, row});
            const group = option.unit ? [...elements, createElement('span', 'unit', getText(option.unit))] : elements;
            // switches are always displayed at the end of the row
            if (option !== item && isSwitch) area.prepend(...group);
            else area.append(...group);
            if (option === item) {
                const main = elements.at(-1);
                main.removeAttribute('aria-label');
                main.id ||= item.name;
                text.htmlFor = main.id;
            }
        }
    }
    return row;
}

function createPages() {
    for (const [id, sections] of Object.entries(optionPages)) {
        const cards = sections.map(section => {
            const card = createElement('div', 'card');
            if (section.title) card.append(createElement('h3', '', getText(section.title)));
            card.append(...section.options.map(createRow));
            return card;
        });
        document.querySelector(`#${id} h2`).after(...cards);
    }
}

// Permissions are modified immediately
function initPermission(checkbox, permission) {
    const request = {permissions: [permission]};
    const refresh = () => chrome.permissions.contains(request, granted => { checkbox.checked = granted; });
    checkbox.addEventListener('change', () => {
        if (checkbox.checked) chrome.permissions.request(request, refresh);
        else chrome.permissions.remove(request, refresh);
    });
    refresh();
}

// Values

function isSame(name) {
    return JSON.stringify(options[name]) === JSON.stringify(savedOptions[name]);
}

function isModified() {
    return !Object.keys(factorySettings).every(isSame);
}

// Display all values, except in the field where the user is typing
function update(currentField) {
    applyTheme(options.theme);
    for (const {row} of controls) row.classList.remove('modified');
    for (const {item, elements, row} of controls) {
        let value = options[item.name];
        if (item.scale) value = parseFloat((value * item.scale).toFixed(3));
        for (const element of elements) {
            if (element.type === 'checkbox') element.checked = value;
            else if (element !== currentField) element.value = value;
            element.disabled = Boolean(item.dependsOn) && !options[item.dependsOn];
        }
        if (!isSame(item.name)) row.classList.add('modified');
    }
    updateSites();
    updatePlugins();

    const modified = isModified();
    document.body.classList.toggle('unsaved', modified);
    document.getElementById('btnSave').disabled = document.getElementById('btnCancel').disabled = !modified;
}

// 'input' events are fired while the user is typing, and 'change' ones at the end
function onControlChange(event) {
    const element = event.target;
    const item = controls.find(control => control.elements.includes(element))?.item;
    if (!item) return;

    const isTyping = event.type === 'input' && ['number', 'text'].includes(element.type);
    if (element.type === 'checkbox') {
        options[item.name] = element.checked;
    } else if (item.type === 'key') {
        const previous = setActionKey(options, item.name, parseInt(element.value));
        if (previous) showStatus(getText('optKeyMoved', getActionKeyText(previous, 'Title')));
    } else if (element.type === 'number' || element.type === 'range') {
        const {min = -Infinity, max = Infinity, scale = 1} = item;
        const typed = parseFloat(element.value);
        const value = Math.min(Math.max(isNaN(typed) ? factorySettings[item.name] * scale : typed, min), max);
        if (isTyping && value !== typed) return; // not finished: "2" may be the start of "250"
        options[item.name] = parseFloat((value / scale).toFixed(4));
    } else {
        options[item.name] = item.clean ? item.clean(element.value) : element.value;
    }
    update(isTyping ? element : null);
}

// Return options whose values are all valid
function normalizeOptions(values) {
    const result = structuredClone(factorySettings);
    for (const [name, defaultValue] of Object.entries(factorySettings)) {
        const value = values[name];
        if (value === undefined || value === null) continue;
        if (Array.isArray(defaultValue)) {
            if (Array.isArray(value)) result[name] = value.filter(element => typeof element === 'string');
        } else if (typeof defaultValue === 'number') {
            // numbers used to be stored as strings
            if (value !== '' && Number.isFinite(Number(value))) result[name] = Number(value);
        } else {
            result[name] = typeof defaultValue === 'boolean' ? Boolean(value) : String(value);
        }
    }
    result.disabledPlugins.sort(); // older versions didn't sort them
    if (values.darkMode && !values.theme) result.theme = 'dark';
    if (!/^#[\da-f]{6}$/i.test(result.frameBackgroundColor)) result.frameBackgroundColor = factorySettings.frameBackgroundColor;
    for (const {item} of controls) {
        if (item.choices && !Object.hasOwn(item.choices, result[item.name])) result[item.name] = factorySettings[item.name];
        if (item.clean) result[item.name] = item.clean(result[item.name]);
        // imported values are kept within the limits of the field, as typed ones
        if (typeof result[item.name] === 'number') {
            const scale = item.scale || 1;
            if (result[item.name] * scale < item.min) result[item.name] = item.min / scale;
            if (result[item.name] * scale > item.max) result[item.name] = item.max / scale;
        }
    }
    updateMouseButtonOptions(result);
    return result;
}

// Sites

// Return the domain & the path of an address, or null if it isn't valid. See 'isUrlInSite' in common.js.
function getSite(address) {
    const [, domain, path = ''] = address.trim().match(/^(?:https?:\/\/)?(?:www\.)?(\[[\da-f:.]+\]|[\p{L}\p{N}.*_-]+)(?::\d+)?(\/[^\s?#]*)?(?:[?#].*)?$/iu) || [];
    if (!domain) return null;
    let hostname = domain.toLowerCase();
    try {
        // international domains: "é.pt" => "xn--9ca.pt". With a wildcard, the other labels are converted one by one.
        hostname = !domain.includes('*') ? new URL('http://' + domain).hostname : hostname.split('.')
            .map(label => /[^\x00-\x7f]/.test(label) && !label.includes('*') ? new URL('http://' + label).hostname : label).join('.');
    } catch {
        return null;
    }
    return hostname + path.replace(/\/$/, '');
}

function addSite(event) {
    event.preventDefault();
    const field = document.getElementById('txtAddExcludedSite');
    const site = getSite(field.value);
    if (!site) {
        field.select();
        return;
    }
    if (!options.excludedSites.includes(site)) options.excludedSites.push(site);
    field.value = '';
    update();
}

let displayedSites; // the list is built again only when it changes

function updateSites() {
    document.getElementById('lblToggle').textContent = getText(options.whiteListMode ? 'optSectionSitesEnabled' : 'optSectionSitesDisabled');
    const sites = JSON.stringify([options.excludedSites, savedOptions.excludedSites]);
    if (sites === displayedSites) return;
    displayedSites = sites;
    const saved = new Set(savedOptions.excludedSites);
    document.getElementById('selExcludedSites').replaceChildren(...options.excludedSites.map(site => {
        const button = createButton('', () => {
            const index = options.excludedSites.indexOf(site);
            options.excludedSites = options.excludedSites.filter(other => other !== site);
            update();
            // the focus goes to the next site, so that several sites can be removed with the keyboard
            const buttons = document.querySelectorAll('#selExcludedSites button');
            (buttons[Math.min(index, buttons.length - 1)] || document.getElementById('txtAddExcludedSite')).focus();
        });
        button.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        button.className = '';
        button.title = getText('optButtonRemoveSite', site);
        button.setAttribute('aria-label', button.title);

        const element = createElement('li', saved.has(site) ? '' : 'added', site);
        element.append(button);
        return element;
    }));
}

// Plugins

var hoverZoomPlugins = []; // filled by the plugins
const plugins = new Map(); // id => {checkbox, label}
let pluginsLoaded;

// Names of plugins are known only once their scripts are run, so this is done when they are displayed for the first time
function loadPlugins() {
    pluginsLoaded ??= (async () => {
        const files = new Map(); // script => websites
        for (const {js, matches} of chrome.runtime.getManifest().content_scripts) {
            for (const url of js) {
                const path = url.match(/plugins\/.*/)?.[0]; // urls are absolute on Firefox
                if (!path) continue;
                const sites = matches.filter(match => match !== '<all_urls>').map(match => match.replace(/^.*?:\/\/(\*\.)?/, '').replace(/\/\*?$/, ''));
                files.set(path, [...(files.get(path) || []), ...sites]);
            }
        }

        const names = new Map(); // name => websites
        let count = 0;
        await Promise.all([...files].map(([path, sites]) => new Promise(resolve => {
            const script = document.createElement('script');
            script.src = '../' + path;
            script.async = false; // run scripts one after the other: each 'load' event is fired before the next script is run
            script.onload = () => {
                for (const {name} of hoverZoomPlugins.slice(count)) names.set(name, [...(names.get(name) || []), ...sites]);
                count = hoverZoomPlugins.length;
                resolve();
            };
            script.onerror = resolve;
            document.body.append(script);
        })));

        for (const name of [...names.keys()].sort(new Intl.Collator().compare)) {
            const id = name.replace(/[^\w\-_]/g, '').toLowerCase(); // same as in hoverzoom.js
            const label = createElement('label');
            const checkbox = createInput('checkbox');
            label.title = [...new Set(names.get(name))].slice(0, 10).join(', ');
            label.append(checkbox, name);
            checkbox.addEventListener('change', () => enablePlugins([id], checkbox.checked));
            plugins.set(id, {checkbox, label});
        }
        document.getElementById('tblPlugins').append(...[...plugins.values()].map(plugin => plugin.label));
        updatePlugins();
    })();
    return pluginsLoaded;
}

function enablePlugins(ids, enabled) {
    const disabled = new Set(options.disabledPlugins);
    ids.forEach(id => enabled ? disabled.delete(id) : disabled.add(id));
    options.disabledPlugins = [...disabled].sort();
    update();
}

function updatePlugins() {
    for (const [id, {checkbox, label}] of plugins) {
        checkbox.checked = !options.disabledPlugins.includes(id);
        label.classList.toggle('modified', checkbox.checked === savedOptions.disabledPlugins.includes(id));
    }
}

// Import, export & reset

function replaceOptions(settings) {
    // check that these settings come from this extension
    if (['centerImages', 'fullZoomKey', 'hideMouseCursor'].some(name => settings?.[name] === undefined)) {
        showStatus(getText('optImportFailed'), true);
        return false;
    }
    options = normalizeOptions(settings);
    // actions that didn't exist when the settings were exported get their key as when options are loaded
    for (const name of Object.keys(newActionKeys)) if (settings[name] === undefined || settings[name] === null) options[name] = null;
    assignNewActionKeys(options);
    update();
    showStatus(getText('optImport'));
    return true;
}

function parseSettings(text) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function importSettings() {
    const field = document.getElementById('txtBoxImportExportSettings');
    if (replaceOptions(parseSettings(field.value))) field.value = '';
}

function exportSettings() {
    const field = document.getElementById('txtBoxImportExportSettings');
    field.value = JSON.stringify(options);
    field.select();
}

function migrateOldSettings() {
    replaceOptions(parseSettings(localStorage.options));
}

async function resetBannedImages() {
    if (await chrome.runtime.sendMessage({action: 'resetBannedImages'})) showStatus(getText('optBannedImagesReset'));
}

// Navigation

function showPage() {
    const pages = [...document.querySelectorAll('.page')];
    const current = pages.find(page => '#' + page.id === location.hash) || pages[0];
    pages.forEach(page => page.classList.toggle('current', page === current));
    for (const link of document.querySelectorAll('nav a')) {
        if (link.hash === '#' + current.id) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }
    if (current.id === 'plugins') loadPlugins();
}

// Display only the options that contain all the words typed by the user
async function search() {
    const field = document.getElementById('txtSearch');
    if (field.value.trim()) await loadPlugins();

    const words = field.value.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = element => {
        let text = `${element.textContent} ${element.title}`;
        // the names of the keys listed in a field aren't part of the text of the option
        for (const select of element.querySelectorAll('select.key')) text = text.replace(select.textContent, '');
        text = text.toLowerCase();
        return words.every(word => text.includes(word));
    };
    let found = false;
    for (const page of document.querySelectorAll('.page')) {
        for (const card of page.querySelectorAll('.card')) {
            const titleMatches = matches(card.querySelector('h3') || page.querySelector('h2'));
            const rows = [...card.querySelectorAll('.option, .note, details, .formats, #tblPlugins label')];
            rows.forEach(row => { row.hidden = !titleMatches && !matches(row); });
            card.hidden = !titleMatches && rows.every(row => row.hidden);
        }
        page.hidden = !page.querySelector('.card:not([hidden])');
        found ||= !page.hidden;
    }
    document.body.classList.toggle('searching', words.length > 0);
    document.getElementById('noResult').hidden = found;
}

// Options were saved by the popup: keep the modifications that were done in this page
function onMessage(message) {
    if (message.action !== 'optionsChanged') return;
    const values = normalizeOptions(message.options);
    for (const name of Object.keys(factorySettings)) {
        if (isSame(name)) options[name] = structuredClone(values[name]);
    }
    savedOptions = values;
    update();
}

const buttons = {
    btnSave: async () => {
        const draft = structuredClone(options);
        const values = normalizeOptions(draft);
        if (!await saveOptions(values)) return;
        // options modified while they were saved keep their new value
        for (const name of Object.keys(factorySettings)) {
            if (JSON.stringify(options[name]) === JSON.stringify(draft[name])) options[name] = structuredClone(values[name]);
        }
        savedOptions = values;
        update();
        showStatus(getText('optSaved'));
    },
    btnCancel: () => {
        options = structuredClone(savedOptions);
        update();
        showStatus(getText('optCancel'));
    },
    btnReset: () => {
        options = structuredClone(factorySettings);
        update();
        showStatus(getText('optReset'));
    },
    btnImportSettings: importSettings,
    btnExportSettings: exportSettings,
    btnEnableAllPlugins: () => enablePlugins([...plugins.keys()], true),
    btnDisableAllPlugins: () => enablePlugins([...plugins.keys()], false)
};

(async function () {
    createPages();
    translatePage();
    document.getElementById('version').textContent = getText('optFooterVersionCopyright', chrome.runtime.getManifest().version, String(new Date().getFullYear()));

    savedOptions = normalizeOptions(await loadOptions());
    options = structuredClone(savedOptions);
    update();
    showPage();

    document.addEventListener('input', onControlChange);
    document.addEventListener('change', onControlChange);
    document.getElementById('formAddSite').addEventListener('submit', addSite);
    document.getElementById('txtSearch').addEventListener('input', search);
    for (const [id, action] of Object.entries(buttons)) document.getElementById(id).addEventListener('click', action);
    for (const link of document.querySelectorAll('nav a')) {
        link.addEventListener('click', () => {
            // a page was chosen, so search is over
            document.getElementById('txtSearch').value = '';
            search();
            window.scrollTo(0, 0);
        });
    }
    window.addEventListener('hashchange', showPage);
    window.addEventListener('beforeunload', (event) => {
        if (isModified()) event.preventDefault();
    });
    chrome.runtime.onMessage.addListener(onMessage);
})();
