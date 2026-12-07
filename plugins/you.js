var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'You',
    version:'1.1',
    prepareImgLinks:function (callback) {

        var res = [];

        var initData = null;
        var hzFetchData = sessionStorage.getItem('HZFetchData');
        var hzOpenData = sessionStorage.getItem('HZOpenData');
        var hzSendData = sessionStorage.getItem('HZSendData');

        // Hook 'Fetch' requests and 'Open' & 'Send' XMLHttpRequests to catch data & metadata associated with pictures or videos displayed
        // These client/server requests are issued when user scrolls down to retrieve more data
        // Catched data is stored in sessionStorage for later use by plug-in

        injectPageHook(this, 'you');

        function cleanUrl(url) {
            if (url != undefined) {
                url = url.replace(/\\\\/g, '\\');
                url = url.replace(/\\[uU]00/g, '%');
                try {
                    url = decodeURIComponent(decodeURIComponent(url));
                } catch {}
            }
            return url;
        }

        $('img[src]').each(function() {

            const link = $(this);
            let src = this.src;
            src = decodeURIComponent(src);
            // sample: https://you.com/proxy?url=https://tse3.mm.bing.net/th?id=OIP.IagGmkSmwDtu7hQxAIoF4wHaJQ&pid=Api
            src = src.replace(/^.*url=/, '');

            if (hzSendData && hzSendData.indexOf(src) != -1) {
                try {
                    const sendData = JSON.parse(hzSendData);
                    let search_results = sendData.eventData.search_results;
                    search_results = JSON.parse(search_results);
                    let result = search_results.results.find(r => r.thumbnailUrl == src);
                    if (result) {
                        link.data().hoverZoomSrc = [result.url];
                        res.push(link);
                    }
                } catch {}
            }

            if (hzFetchData && hzFetchData.indexOf(src) != -1) {
                try {
                    const fetchData = JSON.parse(hzFetchData);
                    const result = fetchData.searchResults.results.find(r => r.thumbnailUrl == src);
                    if (result) {
                        link.data().hoverZoomSrc = [result.url];
                        res.push(link);
                    }
                } catch {}
            }
        });

        callback($(res), this.name);
    }
});
