var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'continente.pt, auchan.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://www.auchan.pt/dw/image/v2/BFRC_PRD/on/demandware.static/-/Sites-auchan-pt-master-catalog/default/dwba851406/images/hi-res/004090434.jpg?sw=150&sh=150&sm=fit
        // original: https://www.auchan.pt/dw/image/v2/BFRC_PRD/on/demandware.static/-/Sites-auchan-pt-master-catalog/default/dwba851406/images/hi-res/004090434.jpg
        hoverZoom.urlReplace(res,
            'img[src*="/dw/image/v2/"]',
            /\?.*/,
            ''
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
