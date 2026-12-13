var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Casa SAPO',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://media.casasapo.pt/Z360x270/OAYES/S5/C3860/P31300237/Tphoto/ID8d9add01-0000-0500-0000-00001ab66144.jpg
        // original: https://media.casasapo.pt/Z0x0/OAYES/S5/C3860/P31300237/Tphoto/ID8d9add01-0000-0500-0000-00001ab66144.jpg
        hoverZoom.urlReplace(res,
            'img[src*="casasapo.pt/Z"], img[src*="supercasa.pt/Z"]',
            /\/Z\d+x\d+\//,
            '/Z0x0/',
            ['.property-card', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
