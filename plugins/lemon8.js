var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'lemon8',
    version: '1.1',
    prepareImgLinks: function (callback) {
        const pluginName = this.name;
        var res = [];

        // avatars
        // sample:   https://p16.topbuzzcdn.com/img/user-avatar-alisg/57aecf356dc08cbc34413ecf9684b4ab~1200x0.image
        // fullsize: https://p16.topbuzzcdn.com/img/user-avatar-alisg/57aecf356dc08cbc34413ecf9684b4ab~0x0.jpg
        // sample:   https://p16-lemon8-sign-va.ibyteimg.com/user-avatar-musically/8d64fe5ad0e832997070301c904732b0~tplv-tej9nj120t-shrink:120:0:q75.webp?source=feed_user&x-expires=1682899200&x-signature=OSw%2F%2FQ1Uu67oHoiK0Broe%2FjlXFs%3D
        // fullsize: https://p16-va.topbuzzcdn.com/img/user-avatar-musically/8d64fe5ad0e832997070301c904732b0~0x0.jpg
        hoverZoom.urlReplace(res,
            'img[src*="user-avatar"]',
            /^.*\/(.*?)\/(.*)~.*$/,
            'https://p16-va.topbuzzcdn.com/img/$1/$2~0x0.jpg',
            'a'
        );
        callback($(res), pluginName);

        async function getArticle(href) {
            const url = new URL(href);
            url.searchParams.set('_data', 'routes/$user_link_name_.$article_id');
            // one JSON object per line: {"$ArticleDetail+7216515352409358853":{...},...} or data:{"$ArticleDetail+7216515352409358853":{...}}
            const lines = (await (await fetch(url)).text()).split('\n');
            const line = lines.find(l => /"\$ArticleDetail\+\d+":\{/.test(l));
            const json = JSON.parse(line.replace(/^data:/, ''));
            return json[Object.keys(json).find(key => key.startsWith('$ArticleDetail'))];
        }

        // photos & videos
        // sample: https://www.lemon8-app.com/@hannahcrews/7216515352409358853?region=us
        $(document).off('.hzLemon8').on('mouseenter.hzLemon8', 'a[href]', async function () {
            const link = $(this), data = link.data(), href = this.href;
            if (this.origin !== location.origin || !/^\/@[^/]+\/\d+/.test(this.pathname) || data.hoverZoomLemon8Href === href) return;
            data.hoverZoomLemon8Href = href;
            data.hoverZoomSrc = data.hoverZoomGallerySrc = undefined;

            try {
                const { video, imageList } = await getArticle(href);
                if (data.hoverZoomLemon8Href !== href) return;
                data.hoverZoomGallerySrc = video ? [[video.url + '.video']] : imageList.map(image => [image.url]);
                data.hoverZoomGalleryIndex = 0;
                callback(link, pluginName);
                // Image is displayed if the cursor is still over the link
                hoverZoom.displayPicFromElement(link);
            } catch {
                data.hoverZoomLemon8Href = undefined; // try again on next hover
            }
        });
    }
});
