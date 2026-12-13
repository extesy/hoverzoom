var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Yahoo',
    version:'1.4',
    prepareImgLinks:function (callback) {

        var res = [];

        var initData = '';
        const hzOpenDataJson = sessionStorage.getItem('HZOpenData') || '[]';
        var hzOpenData;
        try {
            hzOpenData = JSON.parse(hzOpenDataJson);
        } catch {}

        // Hook 'Open' XMLHttpRequests to catch data & metadata associated with pictures or videos displayed
        // These client/server requests are issued when user scrolls down to retrieve more data
        // Catched data is stored in sessionStorage for later use by plug-in

        injectPageHook(this, 'yahoo');

        // get init data (before user first scroll)
        if ($('img[src*="/th?id="]').length) {
            chrome.runtime.sendMessage({action:'ajaxRequest',
                                        method:'GET',
                                        url:window.location.href},
                                        function (response) {
                                            initData = response;
                                            $('img[src*="/th?id="]').each(function() {

                                                const link = $(this);
                                                let src = this.src;
                                                let fullsize;
                                                src = decodeURIComponent(src);
                                                // sample: https://tse1.mm.bing.net/th?id=OIP.n2TMZMmSB9xZkLzohW3u5gHaLI&pid=Api&P=0
                                                //  => id: OIP.n2TMZMmSB9xZkLzohW3u5gHaLI
                                                const re = /.*\/th\?id=([^&]{1,})/
                                                const m = src.match(re);
                                                const id = m[1];
                                                fullsize = findFullsizeUrl(id, initData);
                                                if (fullsize) {
                                                    link.data().hoverZoomSrc = [fullsize.replace(/\\/g, '')];
                                                    res.push(link);
                                                } else if (hzOpenData) {
                                                    hzOpenData.some(data => {
                                                        fullsize = findFullsizeUrl(id, data);
                                                        return Boolean(fullsize);
                                                    });
                                                    if (fullsize) {
                                                        link.data().hoverZoomSrc = [fullsize.replace(/\\/g, '').replace(/"/g, '')];
                                                        res.push(link);
                                                    }
                                                }

                                            });
                                        });
        }

        // search "id" in data and return associated "ourl" or "iurl" value
        // sample:
        // data='{..."iurl":"https:\/\/pbs.twimg.com\/media\/Cs6_TuxUkAAmvx-.jpg","sigi":"hcM8a0GED5BD","ourl":"https:\/\/pbs.twimg.com\/media\/Cs6_TuxUkAAmvx-.jpg","ith":"https:\/\/tse4.mm.bing.net\/th?id=OIP.IgVIbT-lr0NE3TIMIa-QoAHaLH\u0026pid=Api\u0026P=0\u0026w=300\u0026h=300"...}'
        //      id: OIP.IgVIbT-lr0NE3TIMIa-QoAHaLH
        // => ourl: https://pbs.twimg.com/media/Cs6_TuxUkAAmvx-.jpg
        function findFullsizeUrl(id, data) {
            let url;
            const idIdx = data.indexOf(id);
            if (idIdx != -1) {
                const ourlIdx = data.lastIndexOf('ourl', idIdx);
                if (ourlIdx != -1) {
                    const urlIdx = ourlIdx + 4 + 2;
                    url = data.substring(urlIdx + 1, data.indexOf('",', urlIdx));
                } else {
                    const iurlIdx = data.lastIndexOf('iurl', idIdx);
                    if (iurlIdx != -1) {
                        const urlIdx = iurlIdx + 4 + 2;
                        url = data.substring(urlIdx + 1, data.indexOf('",', urlIdx));
                    }
                }
            }
            return url;
        }

        hoverZoom.urlReplace(res,
            'img[src*="/http"]',
            [/.*\/(http.*)(\.cf\..*)/, /.*\/(http.*)(?!(\.cf\..*))/],
            ['$1', '$1']
        );

        // sample: <a href="https://r.search.yahoo.com/..." data-origurl="https://lisbonlisboaportugal.com/images/og-images/lisbon-og-tram.jpg">
        $('a[data-origurl]').each(function() {
            const origUrl = this.dataset.origurl;
            const link = $(this);
            const thumbnail = link.find('img')[0];
            const srcs = [];
            if (origUrl) srcs.push(origUrl);
            // displayed if the website of the original doesn't allow other websites to load it
            if (thumbnail && thumbnail.src && !thumbnail.src.startsWith('data:')) {
                srcs.push(thumbnail.src.replace(/&h=\d+/, ''));
            }
            if (srcs.length) {
                link.data().hoverZoomSrc = srcs;
                res.push(link);
            }
        });

        $('a[href*=imgurl]').each(function() {

            var fullsizeUrl = this.href.replace(/(.*)imgurl=(.*?)&(.*)/i, '$2');
            if (! fullsizeUrl.startsWith('http')) fullsizeUrl = "https://" + fullsizeUrl;

            try {
                fullsizeUrl = decodeURIComponent(fullsizeUrl);
                var link = $(this);
                if (link.data().hoverZoomSrc == undefined) { link.data().hoverZoomSrc = [] }
                if (link.data().hoverZoomSrc.indexOf(fullsizeUrl) == -1) {
                    link.data().hoverZoomSrc.unshift(fullsizeUrl);
                    res.push(link);
                }
                // patch Bing's results
                var imgChild = $(this).find('img')[0];
                if (imgChild != undefined) {
                    $(imgChild).data().hoverZoomSrc = [fullsizeUrl];
                }

            } catch(e) {}
        });

        $('[style*=url]').each(function() {
            let link = $(this);
            // extract url from style
            let backgroundImage = this.style.backgroundImage;
            let reUrl = /.*url\s*\(\s*(.*)\s*\).*/i
            backgroundImage = backgroundImage.replace(reUrl, '$1');
            // remove leading & trailing quotes
            let backgroundImageUrl = backgroundImage.replace(/^['"]/, "").replace(/['"]+$/, "");
            let fullsizeUrl = backgroundImageUrl.replace(/.*\/(http.*)/, '$1').replace(/\.cf\..*/, '');
            if (fullsizeUrl != backgroundImageUrl) {

                if (link.data().hoverZoomSrc == undefined) { link.data().hoverZoomSrc = [] }
                if (link.data().hoverZoomSrc.indexOf(fullsizeUrl) == -1) {
                    link.data().hoverZoomSrc.unshift(fullsizeUrl);
                    res.push(link);
                }
            }
        });

        $('a[href*="rurl="]').each(function () {
            var link = $(this),
                href = this.getAttribute('href');

            const imgUrlIndex = href.indexOf('rurl=');
            href = href.substring(imgUrlIndex + 5, href.indexOf('&', imgUrlIndex));
            link.data().href = unescape(href);
            res.push(link);
        });

        callback($(res), this.name);
    }
});
