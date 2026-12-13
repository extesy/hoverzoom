var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Observador',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://bordalo.observador.pt/v2/q:70/c:770:433:nowe:0:0/rs:fill:300/plain/https://s3.observador.pt/wp-content/uploads/2026/11/28171513/48192607.jpg
        // original: https://bordalo.observador.pt/v2/q:85/plain/https://s3.observador.pt/wp-content/uploads/2026/11/28171513/48192607.jpg
        hoverZoom.urlReplace(res,
            'img[src*="bordalo.observador.pt/"]',
            /\/v2\/.*?\/?plain\//,
            '/v2/q:85/plain/'
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
