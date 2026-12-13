const isChromiumBased = !!navigator.userAgentData?.brands?.some(item => item.brand === 'Chromium')

function qsa(s) {
  return document.querySelectorAll(s);
}

// Items of chrome.storage.sync can't exceed 8 KB (QUOTA_BYTES_PER_ITEM), so long lists are stored in several items:
// 'excludedSites', 'excludedSites#1', 'excludedSites#2'...
const SYNC_LIST_CHUNK_SIZE = 6000; // in bytes

function splitList(list) {
  const encoder = new TextEncoder();
  const chunks = [[]];
  let size = 0;
  for (const item of list) {
    const itemSize = encoder.encode(JSON.stringify(item)).length + 1;
    if (size + itemSize > SYNC_LIST_CHUNK_SIZE) {
      chunks.push([]);
      size = 0;
    }
    chunks[chunks.length - 1].push(item);
    size += itemSize;
  }
  return chunks;
}

// keys: object whose keys are the options to get, and whose values are the default values
const optionsStorageGet = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get(null, function (stored) {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      const result = {};
      for (const [key, defaultValue] of Object.entries(keys)) {
        result[key] = key in stored ? stored[key] : structuredClone(defaultValue);
        if (Array.isArray(defaultValue)) {
          for (let i = 1; `${key}#${i}` in stored; i++) {
            result[key] = result[key].concat(stored[`${key}#${i}`]);
          }
        }
      }
      resolve(result);
    });
  });
};

// The promise is rejected if options can't be saved, e.g. if they exceed the storage quota
const optionsStorageSet = async (keys) => {
  const items = {};
  const obsoleteItems = [];
  for (const [key, value] of Object.entries(keys)) {
    if (Array.isArray(value)) {
      const chunks = splitList(value);
      chunks.forEach((chunk, i) => { items[i ? `${key}#${i}` : key] = chunk; });
      obsoleteItems.push({ key, from: chunks.length });
    } else {
      items[key] = value;
    }
  }
  await chrome.storage.sync.set(items);

  // remove what remains of lists that were longer before
  const stored = Object.keys(await chrome.storage.sync.get(null));
  const toRemove = stored.filter(name => obsoleteItems.some(({ key, from }) => name.startsWith(`${key}#`) && parseInt(name.substring(key.length + 1)) >= from));
  if (toRemove.length) await chrome.storage.sync.remove(toRemove);
};

const optionsStorageRemove = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.remove(keys, function () {
      resolve();
    });
  });
};

const sessionStorageGet = async (keys) => {
  if (!chrome.storage.session)
    return localStorageGet(keys);
  return new Promise((resolve, reject) => {
    chrome.storage.session.get(keys, function (result) {
      resolve(result);
    });
  });
};

const sessionStorageSet = async (keys) => {
  if (!chrome.storage.session)
    return localStorageSet(keys);
  return new Promise((resolve, reject) => {
    chrome.storage.session.set(keys, function () {
      resolve();
    });
  });
};

const sessionStorageRemove = async (keys) => {
  if (!chrome.storage.session)
    return localStorageRemove(keys);
  return new Promise((resolve, reject) => {
    chrome.storage.session.remove(keys, function () {
      resolve();
    });
  });
};

const localStorageGet = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, function (result) {
      resolve(result);
    });
  });
};

const localStorageSet = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(keys, function () {
      resolve();
    });
  });
};

const localStorageRemove = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.local.remove(keys, function () {
      resolve();
    });
  });
};

function injectPageHook(plugin, hookName) {
  if (plugin._hzHookInjected) return;
  plugin._hzHookInjected = true;
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('js/hoverZoomPageHook.js');
  script.setAttribute('data-hz-hook', hookName);
  script.onload = script.onerror = function () {
    this.remove();
  };
  (document.head || document.documentElement).appendChild(script);
}

