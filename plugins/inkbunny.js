var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Inkbunny',
    version:'0.2',
    prepareImgLinks:function (callback) {
        let res = [];

        $('a[href*="s/"]').not('.hoverZoomLink').filter(function() {
            return /s\/\d+(-p\d+)?(-latest)?(-?#pictop)?\/?$/.test($(this).attr('href'));
        }).off('mouseover.hzInkbunny').one('mouseover.hzInkbunny', function() {
            let link = $(this);
            let url = link.attr('href');
            $.ajax('https://inkbunny.net' + url).done(function(response) {
                const data = link.data();
                data.hoverZoomSrc = [getImageSrc(link, response)];
                data.hoverZoomCaption = $(response).text().replace(/^\s*(.*) <[\s\S]*/, '$1');
                const multipageContainer = $('#files_area ~ div', response);
                const firstPage = url.replace(/^(.*s\/\d+).*$/, '$1');
                const multipageLinks = $('a[href*="' + firstPage + '"]:has(img)', multipageContainer);

                if (multipageLinks.length) {
                    let startIndex = url.replace(/^(.*s\/\d+)-p(\d+)?.*$/, '$2');

                    if (startIndex === url) {
                        const updated = $('[style*="/overlays/updated.png"]', link);
                        if (updated.length) {
                            const highlightedImg = $('div ~ a[href*="' + firstPage + '"]:has(img)', multipageContainer);
                            startIndex = highlightedImg.attr('href').replace(/^(.*s\/\d+)-p(\d+)?.*$/, '$2');
                            startIndex = parseInt(startIndex) - 1;
                        } else {
                            startIndex = 0;
                        }
                    } else {
                        startIndex = parseInt(startIndex) - 1;
                    }

                    // use thumbnails until the full images are known, so that every page can be displayed
                    data.hoverZoomGallerySrc = multipageLinks.toArray().map(page => [getThumbSrc($(page))]);
                    data.hoverZoomGallerySrc[startIndex] = data.hoverZoomSrc;
                    data.hoverZoomGalleryCaption = multipageLinks.toArray().map(() => data.hoverZoomCaption);
                    data.hoverZoomGalleryIndex = startIndex;
                }
                link.addClass('hoverZoomLink');
                res.push(link);
                hoverZoom.displayPicFromElement(link);
                if (multipageLinks.length) {
                    loadPages(link, multipageLinks);
                }
            });
        });

        // Finds full images one page at a time, and only while the submission is being viewed:
        // some submissions have a lot of pages
        function loadPages(link, multipageLinks) {
            const data = link.data();
            const total = multipageLinks.length;
            const startIndex = data.hoverZoomGalleryIndex;
            let offset = 1, loading = false;

            function loadNextPage() {
                if (loading || offset >= total || !(link.is(hoverZoom.currentLink) || link.is(':hover'))) {
                    return;
                }
                const index = (startIndex + offset++) % total;
                const page = multipageLinks.eq(index);
                loading = true;
                $.ajax('https://inkbunny.net' + page.attr('href')).done(function(response) {
                    data.hoverZoomGallerySrc[index] = [getImageSrc(page, response)];
                }).always(function() {
                    loading = false;
                    loadNextPage();
                });
            }

            link.on('mouseenter', loadNextPage);
            loadNextPage();
        }

        function getImageSrc(link, response) {
            const fullImg = $('a[href*="files/full/"]', response);
            if (fullImg.length && /\.(png|jpg|gif)$/.test(fullImg.attr('href'))) {
                return fullImg.attr('href');
            }
            const screenImg = $('img[src*="files/screen/"]', response);
            return screenImg.length ? screenImg.attr('src') : getThumbSrc(link);
        }

        function getThumbSrc(link) {
            const thumbSrc = link.find('img').attr('src');
            return /_noncustom\.\w+$/.test(thumbSrc) ? thumbSrc : thumbSrc.replace(/thumbnails\/\w+/, 'thumbnails/huge');
        }

        callback($(res), this.name);
    }
});
