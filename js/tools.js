const isChromiumBased = !!navigator.userAgentData?.brands?.some(item => item.brand === 'Chromium')

const optionsStorageGet = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get(keys, function (result) {
      // older versions saved null for action keys missing from the options page
      for (const key in result) {
        if (result[key] === null) result[key] = keys[key];
      }
      resolve(result);
    });
  });
};

const optionsStorageSet = async (keys) => {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set(keys, function () {
      resolve();
    });
  });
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
  document.documentElement.setAttribute('data-hz-hook', hookName);
  document.dispatchEvent(new Event('hzActivatePageHook'));
}

