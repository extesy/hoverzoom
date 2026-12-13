var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'BOL',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://img.bol.pt/producao/imagens/espectaculos/cartaz157926.jpg?v=5
        // original: https://img.bol.pt/producao/imagens/espectaculos/cartaz157926_grande.jpg
        // Posters are covered by the event info when hovered, so the zoom is attached to their container.
        hoverZoom.urlReplace(res,
            'img[src*="img.bol.pt/"][src*="/cartaz"]',
            /(\/cartaz\d+)(?:_grande)?(\.\w+)(?:\?.*)?$/,
            '$1_grande$2',
            ['.item-montra', '.zoom-overlay', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
