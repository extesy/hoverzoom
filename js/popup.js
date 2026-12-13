// Toolbar popup. Modifications are saved immediately.

let options,
    tab; // active tab

function getSite(url) {
    return new URL(url).hostname.replace(/^www\./, '');
}

function initActionKeys() {
    const table = document.getElementById('tableActionKeys');
    for (const name of actionKeys) {
        const label = document.createElement('label');
        label.className = 'row';
        label.title = getActionKeyText(name, 'Description');
        const title = document.createElement('span');
        title.textContent = getActionKeyText(name, 'Title');
        const select = createKeySelect(name);
        select.addEventListener('change', onKeyChange);
        label.append(title, select);
        table.append(label);
    }
}

function update() {
    applyTheme(options.theme);
    document.getElementById('chkExtensionEnabled').checked = options.extensionEnabled;
    document.body.classList.toggle('disabled', !options.extensionEnabled);

    const isWebPage = /^(https?|file):/.test(tab?.url || '');
    document.getElementById('divSite').hidden = !isWebPage || tab.url.startsWith('file:');
    document.getElementById('lblUnavailable').hidden = isWebPage;
    document.getElementById('btnGallery').disabled = !isWebPage || !options.extensionEnabled || isExcludedSite(tab.url);
    if (isWebPage) {
        document.getElementById('lblSite').textContent = chrome.i18n.getMessage('popEnableForSite', [getSite(tab.url)]);
        document.getElementById('chkSite').checked = !isExcludedSite(tab.url);
    }

    for (const input of document.querySelectorAll('[data-option]')) {
        if (input.type === 'checkbox') input.checked = options[input.dataset.option];
        else input.value = options[input.dataset.option];
    }
}

// Display the icon of the site instead of the globe, once it is loaded
function initSiteIcon() {
    const img = document.getElementById('imgSite');
    if (!/^(https?|data):/.test(tab?.favIconUrl || '')) return;
    img.addEventListener('load', () => {
        img.previousElementSibling.remove();
        img.hidden = false;
    });
    img.src = tab.favIconUrl;
}

let pendingSave = Promise.resolve(true);

// Return false if the options couldn't be saved
async function save() {
    pendingSave = saveOptions(structuredClone(options)); // the pages receive the options as they were saved
    const saved = await pendingSave;
    if (!saved) options = await loadOptions(); // display the actual values
    update();
    return saved;
}

// Add the site to the list, or remove it, according to the list mode (blacklist or whitelist)
function onSiteChange(event) {
    const listed = event.target.checked === options.whiteListMode;
    options.excludedSites = options.excludedSites.filter(site => !isUrlInSite(tab.url, site));
    if (listed) options.excludedSites.push(getSite(tab.url));
    save();
}

async function onKeyChange(event) {
    const previous = setActionKey(options, event.target.dataset.option, parseInt(event.target.value));
    if (await save() && previous) showStatus(chrome.i18n.getMessage('optKeyMoved', [getActionKeyText(previous, 'Title')]));
}

(async function () {
    translatePage();
    initActionKeys();
    options = await loadOptions();
    [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    initSiteIcon();
    update();

    document.getElementById('chkExtensionEnabled').addEventListener('change', (event) => {
        options.extensionEnabled = event.target.checked;
        save();
    });
    document.getElementById('chkSite').addEventListener('change', onSiteChange);
    for (const input of document.querySelectorAll('#divSwitches input')) {
        input.addEventListener('change', () => {
            options[input.dataset.option] = input.checked;
            save();
        });
    }
    document.getElementById('btnGallery').addEventListener('click', () => {
        // the gallery is opened by the content script
        chrome.tabs.sendMessage(tab.id, {action: 'openPageGallery'}, {frameId: 0}, () => {
            if (chrome.runtime.lastError) {
                // the page was opened before the extension was installed, or it is protected by the browser
                document.getElementById('btnGallery').disabled = true;
                showStatus(chrome.i18n.getMessage('popUnavailable'), true);
                return;
            }
            window.close();
        });
    });
    document.getElementById('btnOptions').addEventListener('click', async () => {
        await pendingSave; // the pages must receive the options before the popup is closed
        chrome.runtime.openOptionsPage();
        window.close();
    });
})();
