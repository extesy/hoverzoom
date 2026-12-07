// Shared page-world XHR/fetch/state hooks loaded via web_accessible_resources
// (avoids inline <script> injection, which fails under nonce CSP and Trusted Types).
(function () {
    const scriptEl = document.currentScript || document.querySelector('script[data-hz-hook]');
    const hookName = scriptEl && scriptEl.getAttribute('data-hz-hook');
    if (!hookName) return;

    window.__hzPageHooks = window.__hzPageHooks || {};
    if (window.__hzPageHooks[hookName]) return;
    window.__hzPageHooks[hookName] = true;

    function triggerHZ() {
        const fakeA = document.createElement('a');
        (document.head || document.documentElement).appendChild(fakeA);
        (document.head || document.documentElement).removeChild(fakeA);
    }

    function hookXHROpen(onLoad) {
        if (typeof window.oldXHROpen !== 'function') {
            window.oldXHROpen = window.XMLHttpRequest.prototype.open;
        }
        const prevOpen = window.XMLHttpRequest.prototype.open;
        window.XMLHttpRequest.prototype.open = function () {
            this.addEventListener('load', function () {
                try {
                    onLoad(this.responseText || '');
                } catch {}
            });
            return prevOpen.apply(this, arguments);
        };
    }

    function hookXHRSend(onSend) {
        const prevSend = window.XMLHttpRequest.prototype.send;
        window.XMLHttpRequest.prototype.send = function (data) {
            try {
                onSend(data);
            } catch {}
            return prevSend.apply(this, arguments);
        };
    }

    function hookFetch(onResponse) {
        if (typeof window.fetch !== 'function') return;
        const prevFetch = window.fetch;
        window.fetch = async function () {
            const response = await prevFetch.apply(this, arguments);
            try {
                onResponse(response);
            } catch {}
            return response;
        };
    }

    function pushJsonArray(key, item) {
        let list;
        try {
            list = JSON.parse(sessionStorage.getItem(key) || '[]');
            if (!Array.isArray(list)) list = [];
        } catch {
            list = [];
        }
        list.push(item);
        try {
            sessionStorage.setItem(key, JSON.stringify(list));
        } catch {
            sessionStorage.setItem(key, JSON.stringify([item]));
        }
    }

    function unshiftCappedArray(key, item, maxLen) {
        let list;
        try {
            list = JSON.parse(sessionStorage.getItem(key) || '[]');
            if (!Array.isArray(list)) list = [];
        } catch {
            list = [];
        }
        list.unshift(item);
        let serialized = JSON.stringify(list);
        while (serialized.length > maxLen && list.length > 1) {
            list.pop();
            serialized = JSON.stringify(list);
        }
        try {
            sessionStorage.setItem(key, serialized);
        } catch {
            sessionStorage.setItem(key, JSON.stringify([item]));
        }
    }

    const hooks = {
        facebook: function () {
            hookXHROpen(function (data) {
                if (data.indexOf('jpg') !== -1) {
                    pushJsonArray('HZFacebookOpenData', JSON.parse(data));
                }
            });
        },
        flickr: function () {
            hookXHROpen(function (data) {
                if (!/secret/.test(data)) return;
                const sep = '<HOOKED_DATA_SPLITTER>';
                const oldHookedData = sessionStorage.getItem('hookedData');
                if (oldHookedData) {
                    const oldHookedDataA = oldHookedData.split(sep);
                    const newHookedData = oldHookedDataA.slice(Math.max(0, oldHookedDataA.length - 10)).join(sep);
                    sessionStorage.setItem('hookedData', newHookedData + sep + data);
                } else {
                    sessionStorage.setItem('hookedData', data);
                }
                triggerHZ();
            });
        },
        temu: function () {
            hookXHROpen(function (data) {
                if (data.indexOf('cover_image_url') !== -1) {
                    unshiftCappedArray('HZOpenData', data, 1000000);
                }
            });
        },
        douyin: function () {
            hookXHROpen(function (data) {
                if (data.indexOf('cover') !== -1) {
                    pushJsonArray('HZDouyinOpenData', JSON.parse(data));
                }
            });
        },
        lemon8: function () {
            hookFetch(function (response) {
                response.clone().json().then(function (body) {
                    pushJsonArray('HZLemon8FetchData', body);
                }).catch(function () {});
            });
        },
        qwant: function () {
            hookFetch(function (response) {
                response.clone().json().then(function (fetched) {
                    if (fetched && fetched.data && fetched.data.result && fetched.data.result.items) {
                        sessionStorage.setItem('fetchedData', JSON.stringify(fetched.data.result.items));
                        triggerHZ();
                    }
                }).catch(function () {});
            });
        },
        sogou: function () {
            function syncSogou() {
                try {
                    const sogouDataOld = sessionStorage.getItem('SogouData');
                    const sogouDataNew = JSON.stringify(window.__INITIAL_STATE__);
                    if (sogouDataNew !== undefined && sogouDataNew !== sogouDataOld) {
                        sessionStorage.setItem('SogouData', sogouDataNew);
                        triggerHZ();
                    }
                } catch {}
            }
            if (document.readyState !== 'loading') {
                syncSogou();
            } else {
                document.addEventListener('DOMContentLoaded', syncSogou);
            }
            document.addEventListener('hzSogouSync', syncSogou);
        },
        tiktok: function () {
            hookXHRSend(function (data) {
                if (typeof data !== 'string' || data.indexOf('author_id') === -1 || data.indexOf('group_id') === -1) return;
                const storedData = sessionStorage.getItem('HZTikTokSendData');
                if (storedData == undefined) {
                    sessionStorage.setItem('HZTikTokSendData', data);
                } else if (storedData.length + data.length < 5000000) {
                    sessionStorage.setItem('HZTikTokSendData', storedData + data);
                } else {
                    sessionStorage.setItem('HZTikTokSendData', storedData.slice(1000000) + data);
                }
            });
        },
        yahoo: function () {
            hookXHROpen(function (data) {
                if (data.indexOf('{"html":') !== -1) {
                    unshiftCappedArray('HZOpenData', data, 1000000);
                    triggerHZ();
                }
            });
        },
        yandex: function () {
            function saveHooked(text) {
                try {
                    if (!text || (text.indexOf('"serpList"') === -1 && text.indexOf('"entities"') === -1 && text.indexOf('"rld"') === -1)) return;
                    let stored = JSON.parse(sessionStorage.getItem('hookedData') || '[]');
                    stored = stored.slice(Math.max(0, stored.length - 20));
                    if (stored.indexOf(text) !== -1) return;
                    stored.push(text);
                    sessionStorage.setItem('hookedData', JSON.stringify(stored));
                    triggerHZ();
                } catch {}
            }
            hookXHROpen(saveHooked);
            hookFetch(function (res) {
                res.clone().text().then(saveHooked).catch(function () {});
            });
        },
        you: function () {
            hookFetch(function (response) {
                response.clone().json().then(function (body) {
                    const data = JSON.stringify(body);
                    if (data.indexOf('searchResults') !== -1) {
                        sessionStorage.setItem('HZFetchData', data);
                        triggerHZ();
                    }
                }).catch(function () {});
            });
            hookXHROpen(function (data) {
                if (data.indexOf('search_results') !== -1) {
                    sessionStorage.setItem('HZOpenData', data);
                    triggerHZ();
                }
            });
            hookXHRSend(function (data) {
                if (typeof data === 'string' && data.indexOf('search_results') !== -1) {
                    sessionStorage.setItem('HZSendData', data);
                    triggerHZ();
                }
            });
        }
    };

    if (hooks[hookName]) {
        hooks[hookName]();
    }
})();
