var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'livechart',
    version: '0.1',
    prepareImgLinks: function(callback) {
        var res = [];

        // Images come in two sizes, listed in the img srcset as 1x and 2x.
        // poster:   https://u.livechart.me/anime/12346/poster_image/7a26b02c75f426a89ce7558522114c70.webp/small.jpg (175x250)
        //        -> https://u.livechart.me/anime/12346/poster_image/7a26b02c75f426a89ce7558522114c70.webp/large.jpg (350x500)
        // logo:     https://u.livechart.me/streaming_service/248/logo/021ce3e43f14abf627b8ffa0d95f756c.png/small.png
        //        -> https://u.livechart.me/streaming_service/248/logo/021ce3e43f14abf627b8ffa0d95f756c.png/large.png
        hoverZoom.urlReplace(res,
            'img[src*="u.livechart.me/"]',
            /\/small\.(jpe?g|png|webp)$/i,
            '/large.$1'
        );

        callback($(res), this.name);
    }
});
