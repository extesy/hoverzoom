var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'FacebookGraph',
    version:'2.0',

    prepareImgLinks:function (callback) {
        var res = [];

        // Facebook profile pictures embedded in other sites
        // sample: https://graph.facebook.com/v2.9/1125844704094568/picture?type=square&height=64&width=64
        //      => https://graph.facebook.com/v2.9/1125844704094568/picture?type=large&width=9999
        hoverZoom.urlReplace(res,
            'img[src*="graph.facebook.com"]',
            /\/picture.*/,
            '/picture?type=large&width=9999'
        );

        callback($(res), this.name);
    }
});
