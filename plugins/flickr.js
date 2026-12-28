var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Flickr',
    version:'1.5',
    prepareImgLinks:function (callback) {
        cLog('Plug-In: ' + this.name);

        var name = this.name;
        var res = [];

        // load href and extract photo url
        function loadHref(link, href) {

            chrome.runtime.sendMessage({action:'ajaxGet', url:href}, function (response) {

                if (response == null) { return; }

                const index1 = response.indexOf('{"photoModel":');
                if (index1 === -1) { return; }
                const index2 = hoverZoom.matchBracket(response, index1); // find closing "}"
                const usefulData = response.substring(index1, index2 + 1);
                try {
                    const responseJson = JSON.parse(usefulData);
                    const fullsize = responseJson.photoModel.descendingSizes[0].url;
                    const caption = `${responseJson.photoModel.title} - ${responseJson.photoModel.description}`;
                    link.data().hoverZoomSrc = [fullsize];
                    link.data().hoverZoomCaption = caption;
                    var res = [];
                    res.push(link);
                    callback($(res), name);
                    // Image is displayed if the cursor is still over the link
                    if (link.data().hoverZoomMouseOver)
                        hoverZoom.displayPicFromElement(link);

                } catch (e) { return; }
            });
        }

        // links
        // samples:
        // https://www.flickr.com/photos/wouters_wildlife_photography/41115777661/in/album-72157627890400624
        // https://www.flickr.com/photos/wouters_wildlife_photography/52029810743/in/photostream/
        // https://www.flickr.com/photos/davidsphotobook/54141695644
        // https://www.flickr.com/photos/wimboonfotografie/
        // https://www.flickr.com/photos/cirdan-travels/54093501508/
        // https://www.flickr.com/photos/michafink/archives/date-posted/2023/02/05/
        // https://www.flickr.com/photos/michafink/52670316192/
        // https://www.flickr.com/photos/99548464@N08/54130477150/in/faves-191962934@N02/

        $('a[href*="/photos/"]').one('mouseover', function() {
            const link = $(this);
            if (link.data().hoverZoomMouseOver) return;
            link.data().hoverZoomMouseOver = true;
            const href = this.href;
            loadHref(link, href);

        }).one('mouseleave', function() {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // maps
        // sample: https://live.staticflickr.com/65535/54143491984_5d617ca1cf_s.jpg => id: 54143491984

        $('img[src*="live.staticflickr.com"]').filter(function() {
            // photos inside links are handled above
            return /\/\d{4,}_/.test(this.src) && !this.closest('a[href*="/photos/"]');
        }).each(function() {
            // core skips images with a source, otherwise it would display the thumbnail before the photo is found
            $(this).data().hoverZoomSrc ??= [];
        }).one('mouseover', function() {
            const link = $(this);
            if (link.data().hoverZoomMouseOver) return;
            link.data().hoverZoomMouseOver = true;
            // redirects to the page of the photo
            loadHref(link, 'https://www.flickr.com/photo.gne?id=' + this.src.match(/\/(\d{4,})_/)[1]);
        }).one('mouseleave', function() {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // avatars
        //   sample: https://farm66.staticflickr.com/65535/buddyicons/199331830@N02.jpg
        // fullsize: https://farm66.staticflickr.com/65535/buddyicons/199331830@N02_r.jpg

        $('[style*=url]').each(function() {
            var link = $(this);
            // extract url from style
            var backgroundImage = this.style.backgroundImage;
            const reUrl = /.*url\s*\(\s*(.*)\s*\).*/i
            backgroundImage = backgroundImage.replace(reUrl, '$1');
            // remove leading & trailing quotes
            var backgroundImageUrl = backgroundImage.replace(/^['"]/, "").replace(/['"]+$/, "");

            var fullsizeUrl = backgroundImageUrl.replace(/(\/buddyicons\/\d+@N\d+).*/, '$1_r.jpg');
            if (fullsizeUrl != backgroundImageUrl) {
                if (link.data().hoverZoomSrc == undefined) { link.data().hoverZoomSrc = [] }
                if (link.data().hoverZoomSrc.indexOf(fullsizeUrl) == -1) {
                    link.data().hoverZoomSrc.unshift(fullsizeUrl);
                    res.push(link);
                }
            }
        });

        callback($(res), name);
    }

});