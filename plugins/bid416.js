var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'bid416',
    version: '0.1',
    prepareImgLinks: function(callback) {
        var res = [];

        // Lot images come in several sizes; _largesize is the biggest (up to 1000px):
        // thumb: https://bid416.blob.core.windows.net/assets/media/14f166d0-d4a5-48fd-9652-ca14808bd483_thumbcrop.jpg (300px)
        // lot page: https://bid416.blob.core.windows.net/assets/media/14f166d0-d4a5-48fd-9652-ca14808bd483_fullsize.jpg (460px)
        // large: https://bid416.blob.core.windows.net/assets/media/14f166d0-d4a5-48fd-9652-ca14808bd483_largesize.jpg (1000px)
        hoverZoom.urlReplace(res,
            'img[src*="bid416.blob.core.windows.net/"]',
            /_(?:thumbcrop|thumbfit|fullsize)\.jpg$/i,
            '_largesize.jpg'
        );

        callback($(res), this.name);
    }
});
