var hoverZoomPlugins = hoverZoomPlugins || [],
    regexImgUrl = /\.(jpe?g|jfif|gifv?|a?png|webm|mp4|3gpp|svg|webp|avif|bmp|ico|xbm)([\?#].*)?$/i,
    regexSpecialChars = /[\r\n\t\v\f]/g,
    regexForbiddenChars = /[\\/:*?"<>|~]/g,
    debug = false,
    logger = new Logger(),
    hls = null, // https://github.com/video-dev/hls.js/
    fmp4Data = { 'audio': [], 'video': [], 'audiovideo': [] };

function cLog(msg) {
    if (debug && msg) {
        console.log(msg);
    }
}

function cTime(msg) {
    if (debug) {
        console.time(msg);
    }
}

function cTimeEnd(msg) {
    if (debug) {
        console.timeEnd(msg);
    }
}

function Logger() {
    this.logger = {};
    if (debug) {
        for (var m in console) {
            if (typeof console[m] == 'function')
                this.logger[m] = console[m].bind(window.console);
        }

        this.logger.enterFunc = function() { console.info('enter: ' + this.enterFunc.caller.name); }
        this.logger.leaveFunc = function() { console.info('leave: ' + this.leaveFunc.caller.name); }
    } else {
        for (var m in console) {
            if (typeof console[m] == 'function')
                this.logger[m] = function () {}
        }

        this.logger.enterFunc = function() {}
        this.logger.leaveFunc = function() {}
    }
    return this.logger;
}

var hoverZoom = {

    options:{},
    currentLink:null,
    hzViewer:null,
    hzLoader:null,
    hzViewerCss:{
        'background':'none',
        'line-height':'0px',
        'overflow':'visible', // shadows are larger than the padding
        'padding':'5px',
        'position':'absolute',
        'z-index':2147483647,
        'transform':''
    },
    hzLoaderCss:{
        'background':'none',
        'border-style':'solid',
        'border-width':'4px',
        'line-height':'0px',
        'overflow':'hidden',
        'padding':'0px',
        'margin':'4px',
        'position':'absolute',
        'z-index':'2147483647',
        'border-radius':'4px',
        'box-shadow':'0px 1px 3px rgba(0, 0, 0, 0.4)'
    },
    hzContainerCss:{
        'position':'relative',
        'display':'flex',
        'align-items':'center',
        'justify-content':'center',
        'pointer-events':'none'
    },
    hzViewerLoadingCss:{ // green
        'border-color':'#e1ffbf',
        'background-color':'#e1ffbf'
    },
    hzViewerSkippedCss:{ // orange
        'border-color':'#ffdfbf',
        'background-color':'#ffdfbf'
    },
    hzViewerErrorCss:{ // red
        'border-color':'#ffbfbf',
        'background-color':'#ffbfbf'
    },
    pageGenerator:'',

    loadHoverZoom:function () {
        var hz = hoverZoom,
            wnd = $(window),
            body = $(document.body),
            hzAbove = null,
            hzBelow = null,
            hzCaptionMiscellaneous = null,
            hzDetails = null,
            hzGallery = null,
            imgFullSize = null,
            audioControls = null,
            imgThumb = null,
            mousePos = {},
            loading = false,
            loadFullSizeImageTimeout,
            preloadTimeout,
            actionKeyDown = false,
            fullZoomKeyDown = false,
            hideKeyDown = false,
            plusKeyDown = false,
            minusKeyDown = false,
            arrowUpKeyDown = false,
            arrowDownKeyDown = false,
            viewerLocked = false,
            zoomFactor = 1,
            zoomFactorSrc = null, // source whose natural size zoomFactor was set for
            fitZoomFactor = 1, // zoom factor for which the media fits in the window, at most 1
            zoomSpeedFactor = 1,
            rotation = 0, // clockwise rotation of the media, in degrees: 0, 90, 180 or 270
            flip = 0, // 0: none, 1: horizontal, 2: horizontal & vertical, 3: vertical
            pageActionShown = false,
            skipFadeIn = false,
            titledElements = null,
            body100pct = true,
            linkRect = null,
            noFocusMsgAlreadyDisplayed = false,
            lastScrollTime = 0,
            currentSrcToken = 0,
            pendingKeyUpAction = null, // key pressed while the media was displayed: released elsewhere, it does nothing
            failedUrl = null; // url that can't be loaded: don't try again until the mouse leaves the link
            /*panning = true,
            panningThumb = null;*/

        var srcDetails = {
                url:'',
                audioUrl:'',
                audioMuted:false,
                subtitlesUrl:'',
                host:'',
                naturalHeight:0,
                naturalWidth:0,
                naturalSrc:'',
                displayedHeight:0,
                displayedWidth:0,
                video:false,
                playlist:false,
                audio:false,
                contentLength:0,
                lastModified:''
            };

        // shadows are visible on any background
        const mediaShadow = '0 0 1px rgba(0, 0, 0, 0.7), 0 4px 24px rgba(0, 0, 0, 0.45)',
            captionShadow = '0 0 1px rgba(0, 0, 0, 0.7), 0 2px 8px rgba(0, 0, 0, 0.35)',
            captionFont = '600 11px/1.35 system-ui, sans-serif'; // the size is an option

        var progressCss = {
                'opacity':'0.5',
                'position':'absolute',
                'max-height':'22px',
                'max-width':'22px',
                'left':'3px',
                'top':'3px',
                'margin':'0',
                'padding':'0',
                'border-radius':'2px'
            },
            imgFullSizeCss = {
                'transform':'',
                'opacity':'1',
                'position':'static',
                'height':'auto',
                'width':'auto',
                'left':'auto',
                'top':'auto',
                'max-height':'none',
                'max-width':'none',
                'margin':'0',
                'padding':'0',
                'border-style':'solid',
                'background-color':'black', // display black background as large images/videos are loading
                'background-size':'100% 100%',
                'background-position':'center',
                'background-repeat':'no-repeat',
                'box-shadow':mediaShadow,
                'outline-style':'none'
            },
            audioControlsCss = {
                'opacity':'1',
                'position':'absolute',
                'left':'0',
                'top':'0',
                'max-height':'20%',
                'max-width':'90%',
                'margin':'0',
                'padding':'1',
                'outline-style':'none'
            },
            msgCss = {
                'font':'menu',
                'font-weight':'bold',
                'color':'white',
                'text-shadow':'1px 1px 2px black, -1px 1px 2px black, 1px -1px 2px black, -1px -1px 2px black',
                'text-align':'center',
                'text-overflow':'clip',
                'overflow':'hidden',
                'overflow-wrap':'break-word',
                'width':'100%',
                'position':'absolute',
                'margin':'5px',
                'padding':'5px'
            },
            msgTextCss = {
                'margin':'5px',
                'padding':'5px'
            },
            msgFontSizeXXXLCss = {
                'font-size':'xxx-large'
            },
            msgFontSizeXXLCss = {
                'font-size':'xx-large'
            },
            msgFontSizeXLCss = {
                'font-size':'x-large'
            },
            msgFontSizeLCss = {
                'font-size':'large'
            },
            msgFontSizeMCss = {
                'font-size':'medium'
            },
            msgFontSizeXSCss = {
                'font-size':'x-small'
            },
            toastCss = {
                'all':'initial', // ignore styles of the page
                'position':'fixed',
                'top':'20px',
                'left':'50%',
                'transform':'translateX(-50%)',
                'z-index':2147483647,
                'box-sizing':'border-box',
                'max-width':'min(90vw, 480px)',
                'padding':'10px 16px',
                'border-radius':'8px',
                'font':'14px/1.4 system-ui, sans-serif',
                'text-align':'center',
                'color':'white',
                'background':'rgba(32, 33, 36, 0.95)',
                'box-shadow':'0 4px 16px rgba(0, 0, 0, 0.4)',
                'pointer-events':'none'
            },
            helpCss = {
                'all':'initial', // ignore styles of the page
                'position':'fixed',
                'top':'50%',
                'left':'50%',
                'transform':'translate(-50%, -50%)',
                'z-index':2147483647,
                'box-sizing':'border-box',
                'display':'grid',
                'grid-template-columns':'auto 1fr',
                'gap':'6px 12px',
                'align-items':'center',
                'max-width':'min(92vw, 520px)',
                'max-height':'92vh',
                'overflow':'auto',
                'padding':'18px 22px',
                'border-radius':'12px',
                'font':'14px/1.4 system-ui, sans-serif',
                'color':'white',
                'background':'rgba(32, 33, 36, 0.96)',
                'box-shadow':'0 8px 32px rgba(0, 0, 0, 0.5)',
                'pointer-events':'none'
            },
            helpKeyCss = {
                'all':'initial',
                'justify-self':'end',
                'padding':'2px 8px',
                'border':'1px solid rgba(255, 255, 255, 0.35)',
                'border-radius':'6px',
                'font':'600 13px/1.4 system-ui, sans-serif',
                'color':'white',
                'background':'rgba(255, 255, 255, 0.12)',
                'white-space':'nowrap'
            },
            helpTextCss = {
                'all':'initial',
                'font':'14px/1.4 system-ui, sans-serif',
                'color':'white'
            },
            hzCaptionCss = {
                'opacity':'1',
                'font':captionFont,
                'text-align':'center',
                'overflow':'hidden',
                'overflow-wrap':'break-word',
                'display':'-webkit-box',
                '-webkit-line-clamp':'2',
                '-webkit-box-orient':'vertical',
                'min-width':'25%',
                'z-index':2147483647,
                'box-shadow':captionShadow
            },
            hzMiscellaneousCss = {
                'opacity':'1',
                'font':captionFont,
                'text-align':'center',
                'overflow':'hidden',
                'overflow-wrap':'break-word',
                'display':'-webkit-box',
                '-webkit-line-clamp':'2',
                '-webkit-box-orient':'vertical',
                'min-width':'25%',
                'z-index':2147483647,
                'box-shadow':captionShadow
            },
            hzDetailCss = {
                'opacity':'1',
                'font':captionFont,
                'white-space':'nowrap',
                'z-index':2147483647,
                'box-shadow':captionShadow
            },
            hzAboveCss = {
                'background':'none',
                'display':'flex',
                'flex-direction':'row',
                'flex-wrap':'nowrap',
                'align-items':'flex-end',
            },
            hzBelowCss = {
                'background':'none',
                'display':'flex',
                'flex-direction':'row',
                'flex-wrap':'nowrap',
                'align-items':'flex-start',
            },
            hzCaptionMiscellaneousCss = {
                'background':'none',
                'display':'flex',
                'margin':'auto',
                'justify-content':'center',
                'min-width':'25%'
            },
            hzDetailsCss = {
                'background':'none',
                'display':'flex',
                'flex-direction':'row',
                'flex-wrap':'nowrap',
                'min-width':'25%',
            },
            hzGalleryInfoCss = {
                'position':'absolute',
                'z-index':'2147483647',
                'padding':'3px 9px',
                'top':'12px',
                'left':'12px',
                'border-radius':'99px',
                'font':'600 12px/1.4 system-ui, sans-serif',
                'color':'white',
                'background':'rgba(32, 33, 36, 0.8)',
                'white-space':'nowrap'
            },
            hzPlaybackProgressCss = {
                'position':'absolute',
                'z-index':'2147483647',
                'left':'8px',
                'right':'8px',
                'bottom':'8px',
                'height':'14px',
                'border-radius':'7px',
                'background':'rgba(0, 0, 0, 0.55)',
                'box-shadow':'0 1px 3px rgba(0, 0, 0, 0.65)',
                'overflow':'hidden',
                'pointer-events':'none'
            },
            hzPlaybackProgressFillCss = {
                'width':'0%',
                'height':'100%',
                'background':'rgba(255, 122, 24, 0.9)'
            },
            hzPlaybackProgressTimeCss = {
                'position':'absolute',
                'left':'0',
                'right':'0',
                'top':'0',
                'height':'14px',
                'font':'600 10px/14px system-ui, sans-serif',
                'color':'white',
                'text-align':'center',
                'text-shadow':'1px 1px 2px black'
            };

        // needed to flip text tracks on videos
        var styleFlip = document.createElement('style');
        styleFlip.innerHTML = `
            .flipX video::-webkit-media-text-track-display {
                transform: matrix(-1, 0, 0, 1, 0, 0) !important;
            }
            .flipXY video::-webkit-media-text-track-display {
                transform: matrix(-1, 0, 0, -1, 0, 0) !important;
            }
            .flipXYX video::-webkit-media-text-track-display {
                transform: matrix(1, 0, 0, -1, 0, 0) !important;
            }`;
        (document.head || document.documentElement).appendChild(styleFlip);

        // blinker
        var styleBlink = document.createElement('style');
        styleBlink.innerHTML = `
            @keyframes blinkWarning {
                0% { color: red; }
                100% { color: white; }
            }
            @-webkit-keyframes blinkWarning {
                0% { color: red; }
                100% { color: white; }
            }
            .blinkWarning {
                -webkit-animation: blinkWarning 1s linear infinite;
                -moz-animation: blinkWarning 1s linear infinite;
                animation: blinkWarning 1s linear infinite;
            }`;
        (document.head || document.documentElement).appendChild(styleBlink);

        // calculate optimal viewer position and size
        function posViewer(position) {

            if (!imgFullSize) {
                return;
            }

            // because of iframes, we should use parent window (= main window) for positioning and sizing
            if (position === undefined || position.top === undefined || position.left === undefined) {
                position = {top:mousePos.top, left:mousePos.left};
            }

            var offset = 20,
                padding = Math.max(options.imagePaddingSize, 0), // prevents imagePaddingSize from going below 0 when set to 0
                zoom = window.devicePixelRatio || 1.0,
                scrollBarHeight = (!options.hScrollBarOverlap && hasScrollbarH() ? 17 / zoom : 0),
                // the space is reduced when the page is zoomed in, but not on screens with a scale above 100%: the status bar isn't smaller there
                statusBarHeight = (!options.statusBarOverlap ? Math.max(30, 30 / zoom) : padding),
                scrollBarWidth = 17 / zoom,
                wndWidth = innerWidth,
                wndHeight = innerHeight,
                bodyStyleLeft = Math.abs(parseInt(document.body.style.left) || 0),
                bodyStyleTop = Math.abs(parseInt(document.body.style.top) || 0),
                bodyScrollLeft = document.body.scrollLeft,
                bodyScrollTop = document.body.scrollTop,
                docStyleLeft = (document.documentElement ? (Math.abs(parseInt(document.documentElement.style.left) || 0)) : 0),
                docStyleTop = (document.documentElement ? (Math.abs(parseInt(document.documentElement.style.top) || 0)) : 0),
                docScrollLeft = (document.documentElement ? document.documentElement.scrollLeft : 0),
                docScrollTop = (document.documentElement ? document.documentElement.scrollTop : 0),
                wndScrollLeft = Math.max(bodyStyleLeft, bodyScrollLeft, docStyleLeft, docScrollLeft),
                wndScrollTop = Math.max(bodyStyleTop, bodyScrollTop, docStyleTop, docScrollTop),
                bodyWidth = document.body.clientWidth,
                displayOnRight = (position.left - wndScrollLeft < wndWidth / 2);

            function adjustCaptionMiscellaneousDetails() {

                // needed to avoid a bug with some websites (e.g. instagram)
                if (hzCaptionMiscellaneous)
                    hzCaptionMiscellaneous.css('max-width', 0);
                if (hzDetails)
                    hzDetails.css('max-width', 0);
                if (hzAbove)
                    hzAbove.css('max-width', 0);
                if (hzBelow)
                    hzBelow.css('max-width', 0);

                // hides caption and details to fill window more with image when fullZoomKey is pressed
                const fullZoomKey = fullZoomKeyDown;
                const hideDetailsandCaptions = options.fullZoomHidesDetailsCaptions;
                const hzAboveHeight = (fullZoomKey && hideDetailsandCaptions || !hzAbove) ? padding : hzAbove.outerHeight(true); // margins included
                const hzBelowHeight = (fullZoomKey && hideDetailsandCaptions || !hzBelow) ? padding : hzBelow.outerHeight(true);

                // needed so height adjusts properly when fullZoomKey is released
                if (!fullZoomKey && hideDetailsandCaptions) {
                    if (hzAbove) hzAbove.show();
                    if (hzBelow) hzBelow.show();
                }

                // this is looped 10x max just in case something goes wrong, to avoid freezing the process
                let i = 0;

                while (!viewerLocked && !isSideways() && hz.hzViewer.height() > wndHeight - statusBarHeight - scrollBarHeight && i++ < 10) {
                    imgFullSize.height(wndHeight - padding - statusBarHeight - scrollBarHeight - (hzAbove ? hzAboveHeight : 0) - (hzBelow ? hzBelowHeight : 0)).width('auto');
                }

                if (hzCaptionMiscellaneous) {
                    hzCaptionMiscellaneous.css('max-width', getDisplayedWidth());
                    hzCaptionMiscellaneous.css('opacity', options.captionOpacity);
                }
                if (hzDetails) {
                    hzDetails.css('max-width', getDisplayedWidth());
                    hzDetails.css('opacity', options.detailsOpacity);
                }
                if (hzAbove) {
                    hzAbove.css('max-width', getDisplayedWidth());
                    if (options.abovePositionOffsetUnit === 'percent') {
                        hzAbove.css('top', options.abovePositionOffset + '%');
                        if (options.abovePositionOffset != 0)
                            hzAbove.css('position', 'absolute');
                    } else {
                        hzAbove.css('margin-bottom', options.abovePositionOffset + 'px');
                    }
                }
                if (hzBelow) {
                    hzBelow.css('max-width', getDisplayedWidth());
                    if (options.belowPositionOffsetUnit === 'percent') {
                        hzBelow.css('bottom', options.belowPositionOffset + '%');
                        if (options.belowPositionOffset != 0)
                            hzBelow.css('position', 'absolute');
                    } else {
                        hzBelow.css('margin-top', options.belowPositionOffset + 'px');
                    }
                }

                // do not display caption nor details if img is too small, or if full zoom key is pressed
                if (getDisplayedWidth() < 50 || (fullZoomKey && hideDetailsandCaptions)) {
                    if (hzAbove) hzAbove.hide();
                    if (hzBelow) hzBelow.hide();
                } else {
                    if (hzAbove) hzAbove.show();
                    if (hzBelow) hzBelow.show();

                    if (hzDetails) {
                        displayDetails();

                        let nb = hzDetails.find('.hzDetail').length;

                        // do not show empty details
                        for (let i = 0; i < nb; i++) {
                            let detail = hzDetails.find('.hzDetail').eq(i);
                            if (!detail.text()) detail.hide();
                        }

                        let i = 0;
                        while (hzDetails[0].scrollWidth - 1 <= hzDetails[0].clientWidth && i < nb ) {
                            let detail = hzDetails.find('.hzDetail').eq(i++);
                            if (detail.text()) detail.show();
                        }
                        i = nb;
                        while (hzDetails[0].scrollWidth - 1 > hzDetails[0].clientWidth && i > 0) {
                            hzDetails.find('.hzDetail').eq(--i).hide();
                        }
                    }
                }

                // a rotated media is made smaller when its captions, as narrow as it is, take more room than expected
                for (let i = 0; !viewerLocked && isSideways() && i < 3; i++) {
                    const excess = hz.hzViewer.height() - (wndHeight - statusBarHeight - scrollBarHeight);
                    if (excess <= 0) break;
                    const width = imgFullSize.width() - excess; // the width of the media before it is rotated is its height on screen
                    imgFullSize.height(imgFullSize.height() * width / imgFullSize.width()).width(width);
                    const margin = (imgFullSize[0].offsetWidth - imgFullSize[0].offsetHeight) / 2;
                    imgFullSize.css('margin', `${margin}px ${-margin}px`);
                    [hzCaptionMiscellaneous, hzDetails, hzAbove, hzBelow].forEach(element => element?.css('max-width', getDisplayedWidth()));
                }
            }

            if ($(hzAbove).height() == 0) hz.hzViewer.css({'padding-top':`${padding}px`});
            if ($(hzBelow).height() == 0) hz.hzViewer.css({'padding-bottom':`${padding}px`});

            if (displayOnRight) {
                position.left += offset;
            } else {
                position.left -= offset;
            }

            if ($('#hzLoader.imgLoading')[0] != undefined) {
                hz.displayImgLoader('loading', position);
                return;
            } else {

                // img fully loaded
                loading = false;
                imgFullSize.css({'background-image':''}); // remove background image displayed during loading

                imgFullSize.width('auto').height('auto').css('margin', 0);
                hz.hzViewer.width('auto').height('auto');
                //hz.hzViewer.css('visibility', 'visible');

                // natural dimensions are sampled for the current source and kept
                // until the source changes: a video only exposes the dimensions of the
                // rendition being decoded and adaptive streams change rendition during
                // playback (e.g. while seeking), which must not resize the viewer
                if (srcDetails.naturalSrc !== srcDetails.url) {
                    srcDetails.naturalSrc = srcDetails.url;
                    srcDetails.naturalWidth = 0;
                    srcDetails.naturalHeight = 0;
                }
                if (!srcDetails.naturalWidth || !srcDetails.naturalHeight) {
                    const media = imgFullSize[0];
                    const size = (media.naturalWidth && media.naturalHeight) ? { width:media.naturalWidth, height:media.naturalHeight } : getVideoNaturalSize(media);
                    if (size.width && size.height) {
                        srcDetails.naturalWidth = size.width;
                        srcDetails.naturalHeight = size.height;
                    }
                }

                if (!srcDetails.naturalWidth || !srcDetails.naturalHeight) {
                    return;
                }

                const sideways = isSideways();
                const availableWidth = wndWidth - offset - padding - 2 * scrollBarWidth;
                const availableHeight = wndHeight - padding - statusBarHeight - scrollBarHeight;

                fitZoomFactor = Math.min(1,
                    availableWidth / (sideways ? srcDetails.naturalHeight : srcDetails.naturalWidth),
                    availableHeight / (sideways ? srcDetails.naturalWidth : srcDetails.naturalHeight));

                // a new item displayed in a locked viewer starts fitted on screen
                if (viewerLocked && zoomFactorSrc !== srcDetails.naturalSrc) {
                    zoomFactorSrc = srcDetails.naturalSrc;
                    zoomFactor = fitZoomFactor;
                }

                // width adjustment
                const fullZoom = options.mouseUnderlap || viewerLocked;
                const fullZoomKey = fullZoomKeyDown;
                if (sideways) {
                    // width & height are swapped on screen: both are set here
                    // captions hidden with the full zoom key take no space
                    const captionsHeight = fullZoomKey && options.fullZoomHidesDetailsCaptions ? 0
                        : (hzAbove ? hzAbove.outerHeight(true) : 0) + (hzBelow ? hzBelow.outerHeight(true) : 0);
                    // same width as media that isn't rotated: the whole window, or the space beside the cursor
                    const widthSpace = (fullZoom || fullZoomKey) ? availableWidth
                        : (displayOnRight ? wndWidth - position.left - padding + wndScrollLeft : position.left - padding - wndScrollLeft);
                    const fitFactor = Math.min(widthSpace / srcDetails.naturalHeight, (availableHeight - captionsHeight) / srcDetails.naturalWidth);
                    let factor = viewerLocked ? zoomFactor : (fullZoomKey ? fitFactor : Math.min(zoomFactor, fitFactor));
                    // the maximum width & height of the options apply to the media before it is rotated: its proportions are kept
                    if (options.maxWidth > 0) factor = Math.min(factor, options.maxWidth / srcDetails.naturalWidth);
                    if (options.maxHeight > 0) factor = Math.min(factor, options.maxHeight / srcDetails.naturalHeight);
                    imgFullSize.width(srcDetails.naturalWidth * factor).height(srcDetails.naturalHeight * factor);
                    // a transform has no effect on the layout: margins give the viewer the dimensions of the rotated media
                    const margin = (imgFullSize[0].offsetWidth - imgFullSize[0].offsetHeight) / 2;
                    imgFullSize.css('margin', `${margin}px ${-margin}px`);
                } else if (viewerLocked) {
                    imgFullSize.width(srcDetails.naturalWidth * zoomFactor);
                } else if (fullZoomKey) {
                    // naturalWidth replaced with wndWidth to make image fill window
                    // offset subtracted to keep image within window's bounds
                    imgFullSize.width(wndWidth - offset - padding - 2 * scrollBarWidth);
                } else if (fullZoom) {
                    imgFullSize.width(Math.min(srcDetails.naturalWidth * zoomFactor, wndWidth - offset - padding - 2 * scrollBarWidth));
                } else if (displayOnRight) {
                    if (srcDetails.naturalWidth * zoomFactor + padding > wndWidth - position.left) {
                        imgFullSize.width(wndWidth - position.left - padding + wndScrollLeft);
                    }
                } else {
                    if (srcDetails.naturalWidth * zoomFactor + padding > position.left) {
                        imgFullSize.width(position.left - padding - wndScrollLeft);
                    }
                }

                // height adjustment
                if (!viewerLocked && !sideways && hz.hzViewer.height() > availableHeight) {
                    imgFullSize.height(wndHeight - padding - statusBarHeight - scrollBarHeight).width('auto');
                }

                adjustCaptionMiscellaneousDetails();

                position.top -= hz.hzViewer.height() / 2;

                // display viewer on the left side if the mouse is on the right
                if (!displayOnRight) {
                    position.left -= hz.hzViewer.width() + padding - offset;
                }

                // horizontal position adjustment if full zoom
                if (fullZoom || fullZoomKey) {
                    if (displayOnRight) {
                        position.left = Math.min(position.left, wndScrollLeft + wndWidth - hz.hzViewer.width() - padding - 2 * scrollBarWidth);
                    } else {
                        position.left = Math.max(position.left, wndScrollLeft);
                    }
                }

                // vertical position adjustments
                const maxTop = wndScrollTop + wndHeight - hz.hzViewer.height() - padding - statusBarHeight - scrollBarHeight;
                if (position.top > maxTop) {
                    position.top = maxTop;
                }
                if (position.top < wndScrollTop + padding) {
                    position.top = wndScrollTop + padding;
                }
                if (fullZoomKey && position.top == wndScrollTop + padding) {
                    position.top = wndScrollTop + padding / 1.5;
                }

                if (options.ambilightEnabled) {
                    updateAmbilight();
                } else {
                    // in case of images with transparent background add background color = frame color
                    let ext = getExtensionFromUrl(srcDetails.url, srcDetails.video, srcDetails.playlist, srcDetails.audio);
                    if (ext == 'gif' || ext == 'svg' || ext == 'png')
                        imgFullSize.css('background-color', options.frameBackgroundColor);
                }
            }

            if (options.centerImages || viewerLocked) {
                hz.hzViewer.css('top', (wndHeight / 2 - hz.hzViewer.height() / 2 - padding / 2 - statusBarHeight / 2 - scrollBarHeight / 2) + 'px');
                hz.hzViewer.css('left', (wndWidth / 2 - hz.hzViewer.width() / 2 - padding / 2 - scrollBarWidth / 2) + 'px');
                hz.hzViewer.css('position', 'fixed');
            } else {
                // this fixes positioning when the body's width is not 100%
                if (body100pct) {
                    position.left -= (wndWidth - bodyWidth) / 2;
                }

                // check that viewer is not too much on the left side
                if (position.left < wndScrollLeft + 0.5 * padding) {
                    position.left = wndScrollLeft + 0.5 * padding;
                }

                // check that viewer is not too much on the right side
                if (position.left + getDisplayedWidth() + 2 * padding > wndScrollLeft + wndWidth) {
                    position.left = wndScrollLeft + 0.5 * padding;
                }

                hz.hzViewer.css({top:Math.round(position.top), left:Math.round(position.left)});
            }
        }

        let lastClientPos = { x: null, y: null };

        function panLockedViewer(event) {
            if (event && typeof event.clientX === 'number') {
                lastClientPos.x = event.clientX;
                lastClientPos.y = event.clientY;
            }
            var clientX = (event && typeof event.clientX === 'number') ? event.clientX : (lastClientPos.x !== null ? lastClientPos.x : (window.innerWidth / 2));
            var clientY = (event && typeof event.clientY === 'number') ? event.clientY : (lastClientPos.y !== null ? lastClientPos.y : (window.innerHeight / 2));
            var width = imgFullSize.width() || imgFullSize[0].width;
            var height = imgFullSize.height() || imgFullSize[0].height;
            if (isSideways()) [width, height] = [height, width];
            var widthOffset = (width - window.innerWidth) / 2;
            var heightOffset = (height - window.innerHeight) / 2;
            var ratioX = 1 - (2 * clientX / window.innerWidth);
            var ratioY = 1 - (2 * clientY / window.innerHeight);
            var dx = widthOffset > 0 ? ratioX * (widthOffset + 50) : 0;
            var dy = heightOffset > 0 ? ratioY * (heightOffset + 50) : 0;
            hz.hzViewer.css('transform', `translate(${dx}px, ${dy}px)`);
        }

        // adapted from: https://gist.github.com/numee/1e7a19cd26113323f1ae
        function hasScrollbarH() {
            var rootElem = document.documentElement || document.body,
                overflowStyle;

            if (typeof rootElem.currentStyle !== 'undefined')
            {
                overflowStyle = rootElem.currentStyle.overflow;
            }
            overflowStyle = overflowStyle || window.getComputedStyle(rootElem, '').overflow;

            var contentOverflows = rootElem.scrollWidth > rootElem.clientWidth;
            var overflowShown = /(visible|auto)/.test(overflowStyle);
            var alwaysShowScroll = overflowStyle === 'scroll';
            return (contentOverflows && overflowShown) || (alwaysShowScroll);
        }

        const videoExtensions = new Set(['3gpp', 'm4v', 'mkv', 'mp4', 'ogv', 'webm', 'm4s']);
        const videoExtensionsWithGif = new Set(['3gpp', 'gif', 'gifv', 'm4v', 'mkv', 'mp4', 'ogv', 'webm']);
        const audioExtensions = new Set(['flac', 'm4a', 'mp3', 'oga', 'ogg', 'opus', 'wav', 'm4s']);

        function isVideoLink(url, includeGifs = false) {
            if (isPlaylistLink(url))
                return false;

            if (url.indexOf('.video') !== -1)
                return true;

            url = url.replace(/.gif(\?width=\d*&|\?)format=mp4/, '.mp4?'); // Fixes reddit preview links, these are mp4 masquerading as gif
            if (url.lastIndexOf('?') > 0)
                url = url.substring(0, url.lastIndexOf('?'));
            const ext = url.substring(url.lastIndexOf('.') + 1).toLowerCase();

            return (includeGifs ? videoExtensionsWithGif.has(ext) : videoExtensions.has(ext))
                || url.indexOf('googlevideo.com/videoplayback') > 0
                || url.indexOf('v.redd.it') > 0;
        }

        function isPlaylistLink(url) {
            return url.indexOf('.m3u8') !== -1 || url.indexOf('.mpd') !== -1;
        }

        function isAudioLink(url) {
            if (url.indexOf('.audio') !== -1) {
                return true;
            }

            if (url.lastIndexOf('?') > 0)
                url = url.substring(0, url.lastIndexOf('?'));
            const ext = url.substring(url.lastIndexOf('.') + 1).toLowerCase();
            return audioExtensions.has(ext);
        }

        function isImageLink(url) {
            if (isVideoLink(url)) return false;
            if (isAudioLink(url)) return false;
            if (isPlaylistLink(url)) return false;
            return true;
        }

        // some plug-ins append:
        // .video to video streams so url = videourl.video
        // .audio to audio streams so url = audiourl.audio
        // .subtitles to subtitles streams so url = subtitlesurl.subtitles
        // url = videourl.video (mandatory) + _audiourl.audio (optional) + _subtitlesurl.subtitles (optional)
        function getVideoAudioSubtitlesFromUrl() {
            const videourl = srcDetails.url.split('.video')[0];
            const audiosubtitlesurl = srcDetails.url.split('.video')[1] || '';
            const subtitlesurl = audiosubtitlesurl.split('.audiomuted')[1] || audiosubtitlesurl.split('.audio')[1] || audiosubtitlesurl;
            const audiourl = (audiosubtitlesurl.indexOf('.audio') != -1 ? (audiosubtitlesurl.indexOf('.audiomuted') != -1 ? audiosubtitlesurl.split('.audiomuted')[0] + '.audiomuted' : (audiosubtitlesurl.split('.audio')[0] + '.audio' || '')) : '');

            if (audiourl.endsWith('.audio')) {
                srcDetails.audioUrl = audiourl.replace(/^_/, '').replace('.audio', '');
                srcDetails.audioMuted = false;
            }
            if (audiourl.endsWith('.audiomuted')) {
                srcDetails.audioUrl = audiourl.replace(/^_/, '').replace('.audiomuted', '');
                srcDetails.audioMuted = true;  // in case of video with audio track embeded + distinct audio track: mute distinct audio track
            }
            srcDetails.subtitlesUrl = '';
            if (subtitlesurl.endsWith('.subtitles')) {
                srcDetails.subtitlesUrl = subtitlesurl.replace(/^_/, '').replace('.subtitles', '');
            }

            srcDetails.url = videourl;

            // If it's a Reddit video (v.redd.it), use the HLS playlist so both video and audio
            // are muxed into the video element by hls.js. This ensures native video controls
            // have working audio/volume controls without duplicate audio elements.
            const redditMatch = srcDetails.url.match(/https?:\/\/v\.redd\.it\/([a-zA-Z0-9]+)/);
            if (redditMatch) {
                srcDetails.url = `https://v.redd.it/${redditMatch[1]}/HLSPlaylist.m3u8`;
                delete srcDetails.audioUrl;
            }
        }

        // best available dimensions for a video: a video only exposes the dimensions of
        // the rendition being decoded (videoWidth/videoHeight) and adaptive streams
        // change rendition during playback (e.g. while seeking), so the dimensions of
        // the best rendition are used instead
        function getVideoNaturalSize(video) {
            const level = (hls && hls.media === video) ? getBestHlsLevel(hls) : undefined;
            if (level && level.width && level.height) {
                return { width:level.width, height:level.height };
            }
            return { width:video.videoWidth, height:video.videoHeight };
        }

        let cancelAmbilightFrame = () => {};

        // Call a function when the next frame of a media is displayed
        function scheduleAmbilight(media, callback) {
            if (media.requestVideoFrameCallback) { // not supported before Firefox 132
                const id = media.requestVideoFrameCallback(callback);
                cancelAmbilightFrame = () => media.cancelVideoFrameCallback(id);
            } else {
                const id = requestAnimationFrame(callback);
                cancelAmbilightFrame = () => cancelAnimationFrame(id);
            }
        }

        // Draw the halo around the image or video. In case of a video the halo is updated at each frame.
        function updateAmbilight() {
            // only one loop at a time
            cancelAmbilightFrame();

            if (!hz.hzViewer || !imgFullSize) return;
            const canvas = hz.hzViewer.find('canvas')[0];
            if (!canvas) return;

            const media = imgFullSize[0];
            const isVideo = media.tagName === 'VIDEO';

            // wait until there is something to draw
            if (isVideo ? media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA : !(media.complete && media.naturalWidth)) {
                scheduleAmbilight(media, updateAmbilight);
                return;
            }

            imgFullSize.css('background-color', '');

            const width = Math.round(imgFullSize.width());
            const height = Math.round(imgFullSize.height());
            if (!width || !height) return;

            const blur = options.ambilightHaloSize * 100;
            const scale = 1 + options.ambilightHaloSize;
            const scaleW = height > width ? (width + height * (scale - 1)) / width : scale;
            const scaleH = height < width ? (height + width * (scale - 1)) / height : scale;
            const padding = 4 * scale * blur;
            // a media rotated by a quarter turn is centered in an area whose width & height are swapped
            const shift = isSideways() ? (height - width) / 2 : 0;

            // setting the dimensions clears the canvas
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            $(canvas).css({
                'padding': padding + 'px',
                'margin-top': -padding - shift + 'px',
                'margin-left': -padding + shift + 'px',
                'filter': 'blur(' + blur + 'px)',
                'transform': `${getMediaTransform()} scale(${scaleW}, ${scaleH})`
            });

            const ctx = canvas.getContext('2d');
            (function draw() {
                // a transparent image would otherwise keep the colors of the previous one
                ctx.clearRect(0, 0, width, height);
                ctx.drawImage(media, 0, 0, width, height);
                if (isVideo && canvas.isConnected && imgFullSize && imgFullSize[0] === media) {
                    scheduleAmbilight(media, draw);
                }
            })();
        }

        function posWhileLoading() {
            if (loading) {
                posViewer();
                if ($('#hzLoader.imgLoading')[0] != undefined && imgFullSize && imgFullSize.height() > 0) {
                    displayFullSizeImage();
                } else {
                    setTimeout(posWhileLoading, 100);
                }
            }
        }

        // Remove the 'title' attribute from all elements to prevent a tooltip from appearing above the zoomed image.
        // Titles are saved so they can be restored later.
        function removeTitles(img) {
            if (titledElements) {
                restoreTitles();
            }
            titledElements = img.parents('[title]').not('iframe, .lightbox, [rel^="lightbox"]');
            // Occasionally, the img element itself will have a title attribute
            // which we like to handle that as well
            titledElements = titledElements.add(img.filter('[title]'));
            titledElements.each(function () {
                $(this).data().hoverZoomTitle = this.getAttribute('title');
                this.title = '';
            });
        }

        // Restore the 'title' attributes
        function restoreTitles() {
            if (!titledElements) {
                return;
            }
            titledElements.each(function () {
                if ($(this).data()) {
                    this.setAttribute('title', $(this).data().hoverZoomTitle);
                }
            });
            titledElements = null;
        }

        // set frame background color and border to match chosen option
        function frameBackgroundColor(color) {
            imgFullSizeCss.borderColor = hzCaptionCss.backgroundColor = hzDetailCss.backgroundColor = hzMiscellaneousCss.backgroundColor = color;

            if (options.fontOutline) {
                // outline text: white font + thin black border
                hzCaptionCss.color = hzMiscellaneousCss.color = hzDetailCss.color = 'white';
                hzCaptionCss.textShadow = hzMiscellaneousCss.textShadow = hzDetailCss.textShadow = '1px 1px 1px black, -1px 1px 1px black, 1px -1px 1px black, -1px -1px 1px black';
                return;
            }

            // update text color in function of frame background color
            let hsl = hz.hexToHSL(color);
            let textColor = (hsl.l > 50 ? 'black' : 'white');
            hzCaptionCss.color = hzMiscellaneousCss.color = hzDetailCss.color = textColor;
            hzCaptionCss.textShadow = hzMiscellaneousCss.textShadow = hzDetailCss.textShadow = '';
        }

        // set border thickness in pixel(s)
        function frameThickness(thickness) {
            // add 1px padding to hide a void that may occur between img & border
            if (thickness == "0") imgFullSizeCss.padding = '0px';
            else imgFullSizeCss.padding = '1px';

            imgFullSizeCss.borderWidth = thickness + 'px';
            imgFullSizeCss.borderRadius = (thickness > 0 ? parseInt(thickness) + 4 : 0) + 'px';
            audioControlsCss.margin = thickness + 'px';
        }

        // show or hide the shadow of captions & details
        function captionDetailShadow(enabled) {
            hzCaptionCss['box-shadow'] = hzMiscellaneousCss['box-shadow'] = hzDetailCss['box-shadow'] = enabled ? captionShadow : 'none';
        }

        // set max width in pixels
        function maxWidth(width) {
            imgFullSizeCss['max-width'] = (width > 0) ? width + 'px' : 'none';
        }

        // set max height in pixels
        function maxHeight(height) {
            imgFullSizeCss['max-height'] = (height > 0) ? height + 'px' : 'none';
        }

        // set font size in pixel(s)
        function fontSize(size) {
            size = parseInt(size);
            hzCaptionCss.fontSize = hzMiscellaneousCss.fontSize = hzDetailCss.fontSize = size + 'px';
            hzDetailCss.paddingTop = 0.3 * size + 'px';
            hzDetailCss.paddingBottom = 0.3 * size + 'px';
            hzDetailCss.paddingLeft = hzDetailCss.paddingRight = 0.7 * size + 'px';
            hzDetailCss.lineHeight = size + 'px';
            hzCaptionCss.padding = hzMiscellaneousCss.padding = 0.3 * size + 'px';
            hzCaptionCss.paddingLeft = hzMiscellaneousCss.paddingLeft = hzCaptionCss.paddingRight = hzMiscellaneousCss.paddingRight = 0.8 * size + 'px';
            hzCaptionCss.marginLeft = hzMiscellaneousCss.marginLeft = hzDetailCss.marginLeft = size + 'px';
            hzCaptionCss.marginRight = hzMiscellaneousCss.marginRight = size + 'px';
            hzCaptionCss.borderRadius = hzMiscellaneousCss.borderRadius = hzDetailCss.borderRadius = 0.5 * size + 'px';
            hzAboveCss.marginBottom = hzBelowCss.marginTop = 0.4 * size + 'px';
        }

        // Stop a video or an audio track and free its resources
        function releaseMedia(media) {
            media.pause();
            media.removeAttribute('src');
            media.load(); // cancels pending download
        }

        function removeMedias() {
            stopMedias();

            if (imgFullSize) {
                imgFullSize.remove();
                imgFullSize = null;
                viewerLocked = false;
            }

            if (audioControls) {
                audioControls.remove();
                audioControls = null;
                viewerLocked = false;
            }
        }

        function stopMedias() {
            if (hls) {
                hls.destroy(); // free resources
                hls = null;
            }
            if (!hz.hzViewer) return;
            hz.hzViewer.find('video, audio').each((_, media) => releaseMedia(media));
        }

        function pauseMedias() {
            pauseMedia('video');
            pauseMedia('audio');
        }

        function pauseMedia(selector) {
            cLog('pauseMedia selector=' + selector);
            if (!hz.hzViewer) return;
            var el = hz.hzViewer.find(selector).get(0);
            if (el) {
                if (selector == 'audio') {
                    cLog('pause audio');
                    el.pause();
                }
                if (selector == 'video') {
                    cLog('pause video');
                    el.pause();
                }
            }
        }

        function playMedias() {
            playMedia('video');
            playMedia('audio');
        }

        function playMedia(selector) {
            cLog('playMedia selector=' + selector);
            if (!hz.hzViewer) return;
            var el = hz.hzViewer.find(selector).get(0);
            if (el) {
                if (selector == 'audio') {
                    cLog('play audio');
                    el.play();
                }
                if (selector == 'video') {
                    cLog('play video');
                    el.play();
                }
            }
        }

        function closeHoverZoomViewer(now) {
            cLog('closeHoverZoomImg(' + now + ')');
            const closeSrcToken = currentSrcToken;
            if (hz.hzLoader) { hz.hzLoader.remove(); hz.hzLoader = null; }
            if ((!now && !imgFullSize) || !hz.hzViewer || fullZoomKeyDown || (!now && viewerLocked)) {
                return;
            }

            restoreTitles();
            hideHelp();

            if (loading) {
                now = true;
            }

            // The media remains visible until the viewer has completely faded out, then it is released.
            // The state is reset right now as another media may be displayed in the meantime.
            const closedHls = hls;
            const closedMedias = hz.hzViewer.find('video, audio').get();
            closedMedias.forEach(media => media.pause());
            hls = null;
            imgFullSize = null;
            audioControls = null;
            viewerLocked = false;
            rotation = 0;
            flip = 0;
            hz.hzViewer.css('pointer-events', 'none');

            function cleanupViewerState() {
                if (closedHls) closedHls.destroy();
                closedMedias.forEach(releaseMedia);

                // If a new source was scheduled/started after this viewer began closing
                // (quick mouse move onto another link while the viewer was still
                // fading out), the viewer now belongs to that new source: do not
                // wipe its state (srcDetails.url / imgFullSize / viewer content).
                if (currentSrcToken !== closeSrcToken) {
                    return;
                }
                hzCaptionMiscellaneous = null;
                hzDetails = null;
                hzAbove = null;
                hzBelow = null;
                hz.hzViewer.empty();
                srcDetails.url = null;
            }

            if (now) {
                hz.hzViewer.stop(true, true).hide();
                cleanupViewerState();
                return;
            }
            hz.hzViewer.stop(true, true).fadeOut(options.fadeDuration, cleanupViewerState);
        }

        // Close the viewer immediately, even if it is locked. Return true if a media was displayed.
        function closeViewerNow() {
            const displayed = imgFullSize !== null;
            viewerLocked = false;
            fullZoomKeyDown = false;
            closeHoverZoomViewer(true);
            cancelSourceLoading();
            return displayed;
        }

        var lastMousePosTop = -1, lastMousePosLeft = -1, cursorHideTimeout = 0;

        function documentMouseMove(event) {
            if (!options.extensionEnabled || fullZoomKeyDown || isExcludedSite() || wnd.height() < 30 || wnd.width() < 30) {
                return;
            }

            if (viewerLocked) {
                // Don't hide cursor on locked viewer & allow clicking.
                if (hz.hzViewer) { hz.hzViewer.css('cursor', 'pointer'); hz.hzViewer.css('pointer-events', 'auto'); }
                if (imgFullSize) panLockedViewer(event);
                return;
            }

            // check that mouse really moved
            if (lastMousePosTop !== mousePos.top || lastMousePosLeft !== mousePos.left) {
                lastMousePosTop = mousePos.top;
                lastMousePosLeft = mousePos.left;

                if (hz.hzViewer && imgFullSize) {
                    showCursor();

                    if (options.hideMouseCursor) {
                        // hide cursor after <delay> ms without mouse move
                        clearTimeout(cursorHideTimeout);
                        cursorHideTimeout = setTimeout(hideCursor, options.hideMouseCursorDelay);
                    }
                }
            }

            var links,
                target = $(event.target),
            // Test if the action key was pressed without moving the mouse
                explicitCall = typeof(event.pageY) === 'undefined';

            // If so, the MouseMove event was triggered programmaticaly, and we don't have details
            // about the mouse position and the event target, so we use the last saved ones.
            if (explicitCall) {
                links = hz.currentLink;
            } else {
                mousePos = {top:event.pageY, left:event.pageX};
                links = target.parents('.hoverZoomLink');
                if (target.hasClass('hoverZoomLink')) {
                    links = links.add(target);
                }
            }

            if (options.mouseUnderlap && target.length && mousePos && linkRect &&
                (imgFullSize && imgFullSize.length && target[0] === imgFullSize[0] ||
                    hz.hzViewer && hz.hzViewer.length && target[0] === hz.hzViewer[0])) {
                if (mousePos.top > linkRect.top && mousePos.top < linkRect.bottom && mousePos.left > linkRect.left && mousePos.left < linkRect.right) {
                    return;
                }
            }

            if (links && links.length > 0) {
                var hoverZoomSrcIndex = links.data().hoverZoomSrcIndex || 0;
                if (links.data().hoverZoomSrc && typeof(links.data().hoverZoomSrc) !== 'undefined' &&
                    links.data().hoverZoomSrc[hoverZoomSrcIndex] &&
                    typeof(links.data().hoverZoomSrc[hoverZoomSrcIndex]) !== 'undefined') {

                    const src = hoverZoom.getFullUrl(links.data().hoverZoomSrc[hoverZoomSrcIndex]);
                    // Happens when the mouse goes from an image to another without hovering the page background
                    if (hz.currentLink && !links.is(hz.currentLink) && !hz.currentLink.has(links[0]).length && !links.has(hz.currentLink[0]).length && srcDetails.url && src !== srcDetails.url) {
                        cLog(`hiding because ${src} !== ${srcDetails.url}`);
                        closeHoverZoomViewer(true);
                    }

                    removeTitles(target);

                    // if the image source has not been set yet
                    if (!imgFullSize) {
                        hz.currentLink = links;
                        // a media that failed to load may have left these
                        rotation = 0;
                        flip = 0;

                        if (links.data().hoverZoomSrc && (!options.actionKey || actionKeyDown)) {
                            // a plugin may give fewer audio sources than video sources
                            const audioSrcs = links.data().hoverZoomAudioSrc;
                            const audioSrc = audioSrcs && audioSrcs[hoverZoomSrcIndex] ? hoverZoom.getFullUrl(audioSrcs[hoverZoomSrcIndex]) : undefined;

                            // only works after img has been loaded
                            /*let height = undefined;
                            let width = undefined;
                            let imgDim = hz.getImageDimensions(src, width, height);*/

                            srcDetails.displayedWidth = links.width();
                            srcDetails.displayedHeight = links.height();

                            srcDetails.url = src;
                            srcDetails.audioUrl = audioSrc;
                            const urlToLoad = srcDetails.audioUrl || srcDetails.url;

                            clearTimeout(loadFullSizeImageTimeout);

                            if (urlToLoad === failedUrl && !explicitCall) return;

                            // if the action key has been pressed over an image, no delay is applied
                            const delay = actionKeyDown || explicitCall ? 0 : (isVideoLink(srcDetails.url) ? options.displayDelayVideo : options.displayDelay);

                            // mark that a new source got scheduled: a pending viewer close
                            // (fade-out still in progress) must not wipe this new state
                            currentSrcToken++;

                            if (urlToLoad && !isImageBanned(urlToLoad)) {
                                loadFullSizeImageTimeout = setTimeout(loadFullSizeImage, delay);
                                loading = true;
                            }
                        }
                    } else {
                        posViewer();
                    }
                }
            } else if (hz.currentLink) {
                cancelSourceLoading();
            } else {
                failedUrl = null; // the mouse left the link of a media that couldn't be loaded
            }
        }

        // create right and middle button timers to handle them separately
        let longRightPressTimer;
        let longMiddlePressTimer;
        // allows mouse functions to be prevented separately
        let preventDefaultContext;
        let preventDefaultAuxClick;
        // for if user releases mouse button before timer goes off
        let shortPressRight = false;
        let shortPressMiddle = false;

        function documentContextMenu(event) {
            if (!preventDefaultContext || hideKeyDown) {
                hideKeyDown = false; // releases hideKey if it was held down
                return;
            }
            event.preventDefault();
        }

        function middleMouseClickEvent(event) {
            if (event.button === 1 && preventDefaultAuxClick && !hideKeyDown) {
                event.preventDefault();
            }
        }

        function preventDefaultMouseAction(disableDefault, button){
            switch (button) {
                case -1:
                case -3:
                    if (disableDefault !== "get") {
                        preventDefaultContext = disableDefault;
                    }
                    return preventDefaultContext;
                case -2:
                case -4:
                    if (disableDefault !== "get") {
                        preventDefaultAuxClick = disableDefault;
                    }
                    return preventDefaultAuxClick;
                default:
                    preventDefaultContext = disableDefault;
                    preventDefaultAuxClick = disableDefault;
            }
        }

        // Actions performed on the displayed media, whether they are triggered by a key or by a mouse button
        const viewerActions = {
            lockImageKey: toggleLock,
            copyImageKey: copyImage,
            copyImageUrlKey: copyLink,
            prevImgKey: () => goToNextMedia(-1),
            nextImgKey: () => goToNextMedia(1),
            flipImageKey: flipImage,
            rotateImageKey: rotateImage,
            banKey: banImage,
            openImageInWindowKey: openInWindow,
            openImageInTabKey: (event) => openInTab(event.shiftKey),
            saveImageKey: saveImage,
            searchImageKey: searchImage,
            pageGalleryKey: openPageGallery
        };

        // Actions that may move the focus to another window are triggered when the key is released,
        // otherwise this page would never be told about it
        const actionsOnKeyUp = ['openImageInWindowKey', 'openImageInTabKey', 'saveImageKey', 'searchImageKey', 'pageGalleryKey'];

        // Return the name of the action associated to a key or to a mouse button
        function getViewerAction(code) {
            return code ? Object.keys(viewerActions).find(name => options[name] === code) : undefined;
        }

        // Enable or disable the extension in this page. Return true if a media was displayed.
        function toggleExtension() {
            options.extensionEnabled = !options.extensionEnabled;
            showToast(options.extensionEnabled ? 'msgExtensionEnabled' : 'msgExtensionDisabled');
            if (options.pageActionEnabled) {
                chrome.runtime.sendMessage({action:'showPageAction', enabled:options.extensionEnabled});
            }
            if (options.extensionEnabled) {
                init();
                return false;
            }
            return closeViewerNow();
        }

        // Media fills the window until the key is released
        function startFullZoom() {
            if (fullZoomKeyDown) return;
            fullZoomKeyDown = true;
            posViewer();
        }

        // Media is hidden until the key is released
        function startHiding() {
            if (hideKeyDown) return;
            hideKeyDown = true;
            if (hz.hzViewer) {
                pauseMedias();
                hz.hzViewer.hide();
            }
        }

        // Media is displayed again
        function stopHiding() {
            hideKeyDown = false;
            if (imgFullSize) {
                hz.hzViewer.show();
                playMedias();
            }
        }

        function mouseAction(mouseButtonKey, img, event) {
            preventDefaultMouseAction((imgFullSize || !hideKeyDown) ? true : false, mouseButtonKey);
            //prevent middle mouse button from firing when action key is used
            if (event.button === 1) document.addEventListener("auxclick", middleMouseClickEvent);
            switch (mouseButtonKey) {
                case options.actionKey:
                    actionKeyDown = true;
                    $(img).mousemove();
                    return;
                case options.toggleKey:
                    toggleExtension();
                    return;
                case options.fullZoomKey:
                    startFullZoom();
                    return;
                case options.closeKey:
                    closeViewerNow();
                    return;
                case options.hideKey:
                    startHiding();
                    return;
                default: {
                    const action = getViewerAction(mouseButtonKey);
                    if (action && imgFullSize) viewerActions[action](event);
                }
            }
        }

        function longClick(mouseButtonKey, event) {
            switch (mouseButtonKey) {
                case -1:
                    shortPressRight = false;
                    break;
                case -2:
                    shortPressMiddle = false;
                    break
                case -3:
                    shortPressRight = false;
                    return;
                case -4:
                    shortPressMiddle = false;
                    return;
                default:
                    return;
            }
            mouseAction(mouseButtonKey, this, event);
        }

        function mouseButtonKeyHandler(mouseButtonKey, img, event) {
            const timerDuration = options.mouseClickHoldTime;
            // -2 or -4 is hold or short middle click, -1 or -3 is hold or short right click
            switch (mouseButtonKey) {
                case -1:
                case -3:
                    longRightPressTimer = setTimeout(longClick.bind(img), timerDuration, mouseButtonKey, event);
                    return;
                case -2:
                case -4:
                    longMiddlePressTimer = setTimeout(longClick.bind(img), timerDuration, mouseButtonKey, event);
                    return;
                default:
            }
        }

        function documentMouseDown(event) {
            if (!isUserEvent(event)) return;
            // locked image or frame around it (but not a video, as clicks control playback)
            if (event.button === 0 && options.clickClosesLockedImage && viewerLocked && imgFullSize && !imgFullSize.is('video') &&
                (event.target === hz.hzViewer[0] || event.target === imgFullSize[0])) {
                closeViewerNow();
                preventDefaultMouseAction(false);
                return false;
            }
            // if image is locked and left click is pressed outside of locked image
            if (event.button === 0 && imgFullSize && event.target !== hz.hzViewer[0] && event.target !== imgFullSize[0]) {
                if (viewerLocked) {
                    viewerLocked = false;
                }
                cancelSourceLoading();
                restoreTitles();
                preventDefaultMouseAction(false);
                return;
            } else if (event.button !== 1 && event.button !== 2) { // We only want right and middle click
                return;
            }
            // Gets mouse button key from event.button
            // -2 or -4 is hold or short middle click, -1 or -3 is hold or short right click
            const  rightButtonKey = (!options.rightShortClickAndHold && options.rightShortClick) ? -3 : -1;
            const  middleButtonKey = (!options.middleShortClickAndHold && options.middleShortClick) ? -4 : -2;
            let mouseButtonKey = [null,middleButtonKey,rightButtonKey,null,null][event.button];

            if (mouseButtonKey === rightButtonKey) shortPressRight = true;
            if (mouseButtonKey === middleButtonKey) shortPressMiddle = true;

            switch (mouseButtonKey) {
                case options.actionKey:
                case options.toggleKey:
                case options.hideKey:
                    mouseButtonKeyHandler(mouseButtonKey, this, event);
                    return;
                default:
                    // The following only trigger when image is displayed
                    if (imgFullSize && ([options.fullZoomKey, options.closeKey].includes(mouseButtonKey) || getViewerAction(mouseButtonKey))) {
                        mouseButtonKeyHandler(mouseButtonKey, this, event);
                    }
                    return;
            }
        }

        function mouseShortClickHandler(mouseButtonKey, img, event) {
            // The following only trigger when image is displayed
            if (!imgFullSize) return;
            // a locked image isn't adjusted by a short click, as it would be confusing when the same button is used to click on it
            if (mouseButtonKey === options.lockImageKey && viewerLocked) return;
            if (mouseButtonKey === options.closeKey || getViewerAction(mouseButtonKey)) {
                mouseAction(mouseButtonKey, img, event);
            }
        }

        function clearMouseButtonTimers(mouseButtonKey) {
            // -2 or -4 is hold or short middle click, -1 or -3 is hold or short right click
            switch (mouseButtonKey) {
                case -1:
                case -3:
                    shortPressRight = false;
                    clearTimeout(longRightPressTimer);
                    break;
                case -2:
                case -4:
                    shortPressMiddle = false;
                    clearTimeout(longMiddlePressTimer);
                    break;
                default:
            }
            // enables mouse button after a delay so it doesn't trigger if previously disabled
            if (preventDefaultMouseAction("get", mouseButtonKey) == true) {
                setTimeout(() => {preventDefaultMouseAction(false, mouseButtonKey)}, 10);
            }
        }

        function documentMouseUp(event) {
            if (!isUserEvent(event)) return;
            if (event.button !== 1 && event.button !== 2) // We only want right and middle click
                return;
            // -2 or -4 is middle click, -1 or -3 is right click
            const rightButtonKey = ((shortPressRight || !options.rightShortClickAndHold) && options.rightShortClick) ? -3 : -1;
            const middleButtonKey = ((shortPressMiddle || !options.middleShortClickAndHold) && options.middleShortClick) ? -4 : -2;
            let mouseButtonKey = [null,middleButtonKey,rightButtonKey,null,null][event.button];

            switch (mouseButtonKey) {
                case options.actionKey:
                    if (actionKeyDown) {
                        actionKeyDown = false;
                        preventDefaultMouseAction(imgFullSize ? true : false, mouseButtonKey);
                        closeHoverZoomViewer();
                    }
                    break;
                case options.fullZoomKey:
                    fullZoomKeyDown = false;
                    $(document).mousemove();
                    break;
                case options.hideKey:
                    stopHiding();
                    $(document).mousemove();
                    break;
                default:
                    if ((mouseButtonKey == -3 && shortPressRight) || (mouseButtonKey == -4 && shortPressMiddle)) {
                        mouseShortClickHandler(mouseButtonKey, this, event);
                    }
            }
            clearMouseButtonTimers(mouseButtonKey);
        }

        // select correct font size for msg depending on img or video width
        function getMsgFontSize() {
            let w = 0;
            let img = hz.hzViewer.find('img').get(0);
            if (img) w = $(img).width();
            let video = hz.hzViewer.find('video').get(0);
            if (video) w = $(video).width();

            if (w > 500) return msgFontSizeXXXLCss;
            if (w > 400) return msgFontSizeXXLCss;
            if (w > 300) return msgFontSizeXLCss;
            if (w > 200) return msgFontSizeLCss;
            if (w > 100) return msgFontSizeMCss;
            return msgFontSizeXSCss;
        }

        // load hls.js in this page if it isn't already
        function loadStreaming() {
            if (typeof playStream === 'function') return Promise.resolve(true);
            return new Promise((resolve) => {
                chrome.runtime.sendMessage({action:'loadStreaming'}, (loaded) => resolve(!chrome.runtime.lastError && loaded === true));
            });
        }

        function loadFullSizeImage() {
            cLog('loadFullSizeImage');

            // hardcode a bug fix for amazon tile image
            if (srcDetails.url && srcDetails.url.startsWith('https://m.media-amazon.') && srcDetails.url.endsWith('tile.gif'))
                return;

            // safety net: the source may have been wiped by a viewer close (fade-out)
            // that completed while this load was pending; nothing to load then
            if (!srcDetails.url) {
                return;
            }

            // If no image is currently displayed...
            if (!imgFullSize) {
                // A new source is taking over the viewer: a pending viewer close
                // (fade-out still in progress) must not wipe this new state.
                currentSrcToken++;
                hz.displayImgLoader('loading');
                hz.createHzViewer(!hideKeyDown);
                zoomFactor = parseInt(options.zoomFactor);

                const rawUrl = srcDetails.url;
                // address as given by the plug-in: banned & failed sources are recognized with it when the mouse comes back
                srcDetails.requestedUrl = srcDetails.audioUrl || srcDetails.url;
                getVideoAudioSubtitlesFromUrl();

                srcDetails.playlist = isPlaylistLink(srcDetails.url);
                srcDetails.video = !srcDetails.playlist && isVideoLink(rawUrl);
                srcDetails.audio = isAudioLink(rawUrl);

                if (srcDetails.video) {
                    if (!options.zoomVideos) {
                        cancelSourceLoading();
                        return;
                    }

                    const video = document.createElement('video');
                    video.style.width = 0;
                    video.style.height = 0;
                    video.controls = viewerLocked;
                    video.loop = true;
                    video.autoplay = true;
                    video.muted = options.muteVideos;
                    video.volume = options.videoVolume;
                    video.src = srcDetails.url;
                    // MKV
                    if (video.src.indexOf('.mkv') !== -1) video.type = 'video/mp4';
                    imgFullSize = $(video).appendTo(hz.hzViewer);
                    video.style.pointerEvents = viewerLocked ? 'auto' : 'none';

                    video.addEventListener('error', srcFullSizeOnError);
                    video.addEventListener('loadedmetadata', function() {
                        posViewer();
                        if (options.videoTimestamp) {
                            addTimestampTrack(video);
                        }
                    });
                    video.addEventListener('loadeddata', function() {
                        srcFullSizeOnLoad();
                        let startPlayPromise = video.play();
                        if (startPlayPromise !== undefined) {
                            startPlayPromise.then(() => {
                                cLog("play started");
                                video.removeAttribute('poster');
                            }).catch(error => {
                                if (error.name === "NotAllowedError") {
                                    // NotAllowedError: play() failed because the user didn't interact with the document first. https://goo.gl/xX8pDD
                                    $(hz.hzViewer.hzContainer).css(hz.hzContainerCss);
                                    cLog("Play not allowed: " + error);
                                    displayMsg("msgClickPageToPlayVideo");
                                    video.removeAttribute('poster');
                                } else {
                                    cLog("Play error: " + error);
                                }
                            });
                        }
                    });

                    if (srcDetails.audioUrl) {
                        const audio = document.createElement('audio');
                        audio.controls = false;
                        audio.autoplay = false;
                        audio.loop = true;
                        audio.defaultMuted = (srcDetails.audioMuted ? true : options.muteVideos);
                        audio.muted = audio.defaultMuted;
                        if (audio.defaultMuted) {
                            audio.setAttribute('muted', '');
                        }
                        audio.volume = options.videoVolume;
                        audio.src = srcDetails.audioUrl;
                        audioControls = $(audio).appendTo(hz.hzViewer);

                        // synchronize audio with video controls
                        audio.addEventListener('loadedmetadata', function() {
                            audio.currentTime = video.currentTime;
                            audio.muted = (srcDetails.audioMuted ? true : (options.muteVideos || video.muted));
                            audio.volume = video.volume;
                            if (!video.paused) {
                                audio.play().catch(() => {});
                            }
                        });

                        video.addEventListener('play', function() {
                            audio.muted = (srcDetails.audioMuted ? true : video.muted);
                            audio.volume = video.volume;
                            audio.play().catch(() => {});
                        });

                        video.addEventListener('pause', function() {
                            audio.pause();
                        });

                        video.addEventListener('seeking', function() {
                            if (audio.readyState >= 1) {
                                audio.currentTime = video.currentTime;
                            }
                        });

                        video.addEventListener('seeked', function() {
                            if (audio.readyState >= 1) {
                                audio.currentTime = video.currentTime;
                            }
                        });

                        video.addEventListener('volumechange', function() {
                            audio.volume = video.volume;
                            audio.muted = (srcDetails.audioMuted ? true : video.muted);
                        });

                        video.addEventListener('ratechange', function() {
                            audio.playbackRate = video.playbackRate;
                        });

                        video.addEventListener('waiting', function() {
                            audio.pause();
                        });

                        video.addEventListener('playing', function() {
                            audio.muted = (srcDetails.audioMuted ? true : video.muted);
                            audio.volume = video.volume;
                            if (!video.paused) {
                                audio.play().catch(() => {});
                            }
                        });

                        video.addEventListener('timeupdate', function() {
                            if (audio.readyState >= 1 && Math.abs(audio.currentTime - video.currentTime) > 0.3) {
                                audio.currentTime = video.currentTime;
                            }
                        });

                        audio.load();
                    }

                    video.load();
                } else if (srcDetails.audio) {

                    if (!options.playAudio) {
                        cancelSourceLoading();
                        return;
                    }

                    var src = (srcDetails.audioUrl ? srcDetails.audioUrl : srcDetails.url).replace('.audio', '');

                    // audio controls are displayed on top of an image provided by extension: 'images/spectrogram.png'
                    srcDetails.url = chrome.runtime.getURL('images/spectrogram.png');
                    srcDetails.audioUrl = src;

                    imgFullSize = $('<img style="border: none" />').appendTo(hz.hzViewer).css('pointer-events', 'none').attr('src', srcDetails.url).addClass('hzPlaceholder');

                    var audio = document.createElement('audio');
                    audio.controls = true; // controls always visible even if not locked
                    audio.autoplay = true;
                    audio.volume = options.audioVolume;
                    audio.src = srcDetails.audioUrl;
                    audioControls = $(audio).appendTo(hz.hzViewer);

                    audio.addEventListener('error', srcFullSizeOnError);
                    audio.addEventListener('loadedmetadata', function() {
                        posViewer();
                    });
                    audio.addEventListener('loadeddata', function() {
                        let startPlayPromise = audio.play();
                        if (startPlayPromise !== undefined) {
                            startPlayPromise.then(() => {
                                cLog("play started");
                            }).catch(error => {
                                if (error.name === "NotAllowedError") {
                                    // NotAllowedError: play() failed because the user didn't interact with the document first. https://goo.gl/xX8pDD
                                    $(hz.hzViewer.hzContainer).css(hz.hzContainerCss);
                                    cLog("Play not allowed: " + error);
                                    displayMsg("msgClickPageToPlayVideo");
                                } else {
                                    cLog("Play error: " + error);
                                }
                            });
                        }
                    });
                    audio.load();
                } else if (srcDetails.playlist) {
                    // instantiate a specific player (= HLS) for playlists (= M3U8 files)
                    // this is needed for browsers that do not support natively playlists, such as Chrome

                    if (!options.zoomVideos) {
                        cancelSourceLoading();
                        return;
                    }

                    const video = document.createElement('video');
                    video.style.width = 0;
                    video.style.height = 0;
                    video.controls = viewerLocked;
                    video.loop = true;
                    video.autoplay = true;
                    video.muted = options.muteVideos;
                    video.volume = options.videoVolume;
                    imgFullSize = $(video).appendTo(hz.hzViewer);
                    video.style.pointerEvents = viewerLocked ? 'auto' : 'none';

                    // data of the stream is kept only if it can be saved
                    fmp4Data = { 'audio': [], 'video': [], 'audiovideo': [] };
                    const streamData = fmp4Data;
                    let keepStreamData = true;
                    chrome.runtime.sendMessage({action:'getPermissionsContains', permissions: ['downloads']}, function(granted) {
                        if (!granted) {
                            keepStreamData = false;
                            Object.values(streamData).forEach(segments => segments.length = 0);
                        }
                    });

                    // hls.js is loaded only when it is needed
                    const streamToken = currentSrcToken;
                    const streamUrl = srcDetails.url;
                    loadStreaming().then((loaded) => {
                        // another source may have been displayed in the meantime
                        if (currentSrcToken !== streamToken || !imgFullSize || imgFullSize[0] !== video) return;
                        if (!loaded) {
                            console.warn('[HoverZoom] Failed to load the video player: ' + streamUrl);
                            removeMedias();
                            cancelSourceLoading();
                            // as for a source that can't be loaded, there is no new attempt until the mouse leaves the link
                            failedUrl = srcDetails.requestedUrl || streamUrl;
                            return;
                        }
                        hls = playStream(video, streamUrl, {
                            debug: debug,
                            log: cLog,
                            onSegment: (type, data) => { if (keepStreamData) streamData[type].push(data); }
                        });
                    });

                    video.addEventListener('error', srcFullSizeOnError);
                    video.addEventListener('loadedmetadata', function() {
                        posViewer();
                        if (options.videoTimestamp) {
                            addTimestampTrack(video);
                        }
                    });
                    video.addEventListener('loadeddata', function() {
                        displayFullSizeImage();

                        let startPlayPromise = video.play();
                        if (startPlayPromise !== undefined) {
                            startPlayPromise.then(() => {
                                cLog("play started");
                                video.removeAttribute('poster');
                            }).catch(error => {
                                if (error.name === "NotAllowedError") {
                                    // NotAllowedError: play() failed because the user didn't interact with the document first. https://goo.gl/xX8pDD
                                    $(hz.hzViewer.hzContainer).css(hz.hzContainerCss);
                                    cLog("Play not allowed: " + error);
                                    displayMsg("msgClickPageToPlayVideo");
                                    video.removeAttribute('poster');
                                } else {
                                    cLog("Play error: " + error);
                                }
                            });
                        }
                    });
                } else {
                    hz.hzViewer.hzContainer = $('<div id="hzContainer"/>').css(hz.hzContainerCss).appendTo(hz.hzViewer);
                    imgFullSize = $('<img style="border: none" />').appendTo(hz.hzViewer.hzContainer).on('load', srcFullSizeOnLoad).on('error', srcFullSizeOnError).css('pointer-events', 'none').attr('src', srcDetails.url);
                    // Note for Chrome: if image is loaded from cache then 'load' event is never fired
                }

                // if video comes with distinct url for audio then get additonal infos for video url only
                const urlDetails = (srcDetails.audio && !srcDetails.video ? srcDetails.audioUrl : srcDetails.url);
                srcDetails.host = getHostFromUrl(urlDetails);
                getAdditionalInfosFromServer(urlDetails);

                skipFadeIn = false;
                imgFullSize.css(progressCss);
                if (options.showWhileLoading && !srcDetails.video) {
                    posWhileLoading();
                }
                posViewer();
            }
            posViewer();
        }

        function addTimestampTrack(video){
            // live streams have no end
            if (!isFinite(video.duration)) return;

            var track;
            if (video.textTracks.length) {
                // reuse previous track: remove all cues
                track = video.textTracks[0];
                for (let c = track.cues.length - 1; c >= 0; c--) {
                    let cue = track.cues[c];
                    track.removeCue(cue);
                }
                track.mode = "hidden"; // needed to update video
            } else {
                track = video.addTextTrack("captions", "English", "en");
            }

            var duration = Math.ceil(video.duration);
            // create an array that hosts the times from decending order
            // TODO: see if there is a way to optimize this as it causes a small lag
            var timer = [];
            for (var time = duration; time >= 0; time--) {
                var hours = Math.floor(time / 3600);
                var minutes = Math.floor((time - hours*3600) / 60);
                var seconds = time % 60;
                var finalTime = "";
                if (hours > 0) {
                    finalTime += hours + ":";
                }
                if (hours > 0 || minutes > 0) {
                    finalTime += (hours > 0 && minutes < 10 ? "0" : "") + minutes + ":";
                }
                finalTime += ((hours > 0 || minutes > 0) && seconds < 10 ? "0" : "") + seconds;
                timer.push(finalTime);
            }
            for (var i = 0; i <= duration; i++) {
                track.addCue(new VTTCue(i, i == duration ? video.duration : i+1, timer[i]));
                track.cues[i].align = "end";
                track.cues[i].position = 100;
                track.cues[i].line = 0;
            }
            track.mode = "showing";
        }

        function srcFullSizeOnLoad() {
            logger.enterFunc();
            // only the last hovered link gets displayed
            if (imgFullSize && srcDetails.url == imgFullSize.prop('src')) {
                loading = false;
                displayFullSizeImage();
            }
        }

        function initLinkRect(elem) {
            linkRect = elem.offset();
            linkRect.bottom = linkRect.top + elem.height();
            linkRect.right = linkRect.left + elem.width();
        }

        function displayMsg(msgId) {
            $('#hzMsg').remove(); // remove previous msg
            let fontSizeCss = getMsgFontSize();
            let msgDiv = $('<div/>', {id:'hzMsg'}).css(msgCss).css(fontSizeCss);
            $('<p/>').text(chrome.i18n.getMessage(msgId)).addClass('blinkWarning').css(msgTextCss).appendTo(msgDiv);
            $(msgDiv).appendTo(hz.hzViewer.hzContainer);
        }

        // display a short message at the top of the page
        // an element of the page with the same id is left alone
        let toast = null;
        function showToast(msgId, duration = 1500) {
            if (toast) toast.remove();
            toast = $('<div/>', {id:'hzToast', role:'status', text:chrome.i18n.getMessage(msgId)}).css(toastCss).appendTo(document.body)
                .delay(duration).fadeOut(300, function() { $(this).remove(); });
        }

        function formatPlaybackTime(seconds) {
            seconds = Math.max(0, Math.floor(seconds || 0));
            let hours = Math.floor(seconds / 3600);
            let minutes = Math.floor((seconds - hours * 3600) / 60);
            let secs = seconds % 60;

            if (hours > 0) {
                return hours + ':' + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
            }
            return minutes + ':' + String(secs).padStart(2, '0');
        }

        function addPlaybackProgress(video) {
            $('#hzPlaybackProgress').remove();

            if (video.hzUpdatePlaybackProgress) {
                video.removeEventListener('loadedmetadata', video.hzUpdatePlaybackProgress);
                video.removeEventListener('durationchange', video.hzUpdatePlaybackProgress);
                video.removeEventListener('timeupdate', video.hzUpdatePlaybackProgress);
                video.removeEventListener('seeked', video.hzUpdatePlaybackProgress);
                video.removeEventListener('play', video.hzUpdatePlaybackProgress);
                video.removeEventListener('pause', video.hzUpdatePlaybackProgress);
            }

            let progress = $('<div/>', {id:'hzPlaybackProgress'}).css(hzPlaybackProgressCss).hide();
            let fill = $('<div/>', {id:'hzPlaybackProgressFill'}).css(hzPlaybackProgressFillCss).appendTo(progress);
            let time = $('<div/>', {id:'hzPlaybackProgressTime'}).css(hzPlaybackProgressTimeCss).appendTo(progress);
            progress.appendTo(hz.hzViewer.hzContainer);

            function updatePlaybackProgress() {
                let duration = video.duration;
                if (!isFinite(duration) || duration <= 0 || viewerLocked) {
                    progress.hide();
                    return;
                }

                let currentTime = Math.min(Math.max(video.currentTime || 0, 0), duration);
                let percent = currentTime / duration * 100;
                fill.css('width', percent.toFixed(2) + '%');
                time.text(formatPlaybackTime(currentTime) + ' / ' + formatPlaybackTime(duration));
                progress.show();
            }

            video.hzUpdatePlaybackProgress = updatePlaybackProgress;
            video.addEventListener('loadedmetadata', updatePlaybackProgress);
            video.addEventListener('durationchange', updatePlaybackProgress);
            video.addEventListener('timeupdate', updatePlaybackProgress);
            video.addEventListener('seeked', updatePlaybackProgress);
            video.addEventListener('play', updatePlaybackProgress);
            video.addEventListener('pause', updatePlaybackProgress);
            updatePlaybackProgress();
        }

        function displayFullSizeImage() {
            cLog('displayFullSizeImage');

            if (!imgFullSize) return; // closed in the meantime

            // check focus
            let focus = document.hasFocus();

            if (hz.hzLoader) { hz.hzLoader.remove(); hz.hzLoader = null; }

            hz.hzViewer.stop(true, true);
            hz.hzViewer.offset({top:-9000, left:-9000}); // hides the image while making it available for size calculations
            hz.hzViewer.empty();

            hz.hzViewer.css('visibility', 'visible');
            // styles are copied, so they aren't lost if options are modified later
            const mediaCss = {...imgFullSizeCss};
            if (!options.viewerShadowEnabled)
                mediaCss['box-shadow'] = 'none';

            if (options.ambilightEnabled) {

                mediaCss['box-shadow'] = 'none';
                mediaCss['border-style'] = 'none';
                mediaCss.borderRadius = 0;

                hz.hzViewer.css('overflow', 'visible');
                hz.hzViewer.css('border', '0px');
                hz.hzViewer.css('padding', options.imagePaddingSize + 'px');
                hz.hzViewer.css('box-shadow', 'none');
                var background = $('<div/>');
                $(background).css('width', 20 * screen.availWidth) // background canvas must be very large in case of zooming
                             .css('height', 20 * screen.availHeight)
                             .css('position', 'fixed')
                             .css('z-index', -2)
                             .css('top', -screen.availHeight)
                             .css('left', -screen.availWidth)
                             .css('pointer-events', 'none')
                             .css('background-color', 'black')
                             .css('opacity', options.ambilightBackgroundOpacity);
                background.appendTo(hz.hzViewer);

                var canvas = $('<canvas/>');
                $(canvas).css('position', 'absolute')
                         .css('z-index', -1)
                         .css('pointer-events', 'none')
                         .css('opacity', 1);
                canvas.appendTo(hz.hzViewer);
            }

            hz.hzViewer.hzContainer = $('<div id="hzContainer"/>').css(hz.hzContainerCss).appendTo(hz.hzViewer);
            imgFullSize.css(mediaCss).css('flex-shrink', 0).appendTo(hz.hzViewer.hzContainer);
            if (rotation || flip) imgFullSize.css('transform', getMediaTransform());
            // the timestamp of a flipped video stays readable (see 'flipImage')
            if (flip && imgFullSize.is('video') && options.videoTimestamp) hz.hzViewer.hzContainer.addClass(['', 'flipX', 'flipXY', 'flipXYX'][flip]);
            // when page looses focus all action keys become inactive
            if (options.enableNoFocusMsg && !focus && !noFocusMsgAlreadyDisplayed) {
                displayMsg("msgClickPageToActivateActionKeys");
                noFocusMsgAlreadyDisplayed = true; // display msg only once so user is warned but not disturbed too much (user might not use action keys at all btw!)
            }

            // in case of video:
            // - display video controls only when video is locked
            // - separate audio stream is controlled by video controls (no duplicate controls)
            let video = hz.hzViewer.find('video')[0];
            if (video) {
                if (options.videoPlaybackProgress) {
                    addPlaybackProgress(video);
                }

                let audio = null;
                if (audioControls)
                    audio = audioControls[0];
                if (audio)
                    $(audio).css({ display: 'none' }).appendTo(hz.hzViewer.hzContainer);
                if (viewerLocked) {
                    video.controls = true;
                }
            } else {
                // audio controls alone
                if (audioControls)
                    audioControls.css(audioControlsCss).css('pointer-events','auto').appendTo(hz.hzViewer.hzContainer);
            }

            if (hz.currentLink) {
                // Sets up the thumbnail as a full-size background
                imgThumb = hz.currentLink;
                var lowResSrc = imgThumb.prop('src');
                if (!lowResSrc) {
                    imgThumb = hz.currentLink.find('[src]');
                    if (imgThumb.length > 0) {
                        imgThumb = $(imgThumb[0]);
                        lowResSrc = imgThumb.prop('src');
                    }
                }
                if (!lowResSrc) {
                    imgThumb = hz.currentLink.find('[style]');
                    if (imgThumb.length > 0) {
                        imgThumb = $(imgThumb[0]);
                        lowResSrc = hz.getThumbUrl(imgThumb[0]);
                    }
                }
                lowResSrc = lowResSrc || 'noimage';
                if (loading && lowResSrc.indexOf('noimage') === -1) {
                    var ext = srcDetails.url.substring(srcDetails.url.length - 3).toLowerCase();
                    if (ext != 'gif' && ext != 'svg' && ext != 'png') {
                        imgFullSize.css({'background-image':'url(' + lowResSrc + ')'});
                    }
                } else {
                    imgThumb = null;
                }
                // set background color = frame color
                if (!options.ambilightEnabled && options.frameThickness != "0") imgFullSize.css('background-color', options.frameBackgroundColor);

                //hz.hzViewer.css('cursor', 'pointer');

                if (viewerLocked) {
                    // Allow clicking on locked image.
                    hz.hzViewer.css('pointer-events', 'auto');
                    if (imgFullSize) imgFullSize.css('pointer-events', 'auto');
                }

                initLinkRect(imgThumb || hz.currentLink);
            }

            if (hz.currentLink) {
                var linkData = hz.currentLink.data();

                if (!options.ambilightEnabled) displayCaptionMiscellaneousDetails();

                if (linkData.hoverZoomGallerySrc && linkData.hoverZoomGallerySrc.length > 1) {
                    var info = (linkData.hoverZoomGalleryIndex + 1) + '/' + linkData.hoverZoomGallerySrc.length;
                    hzGallery = $('<div/>', {id:'hzGallery', text:info}).css(hzGalleryInfoCss).prependTo(hz.hzViewer.hzContainer);
                    if (linkData.hoverZoomGalleryIndex == 0 && linkData.hoverZoomGallerySrc.length > 1) {
                        preloadGalleryImage(1);
                    }
                }
            }

            if (!skipFadeIn && !hideKeyDown) {
                hz.hzViewer.hide().fadeTo(options.fadeDuration, options.picturesOpacity);
            }

            // The image size is not yet available in the onload so I have to delay the positioning
            setTimeout(() => {
                if (!imgFullSize) return; // closed in the meantime
                posViewer();
                if (options.autoLockImages) {
                    const zoomFactorDefault = parseInt(options.zoomFactor);
                    const useZoomFactor = options.lockImageZoomFactorEnabled;
                    const zoomDefaultEnabled = options.lockImageZoomDefaultEnabled;
                    const width = imgFullSize.width() || imgFullSize[0].width;
                    const zoomFactorFit = width / srcDetails.naturalWidth;

                    if (zoomDefaultEnabled) {
                        zoomFactor = useZoomFactor ? zoomFactorDefault : 1;
                    } else {
                        zoomFactor = zoomFactorFit;
                    }
                    zoomFactorSrc = srcDetails.naturalSrc;
                    viewerLocked = true;
                    // Allow clicking on locked image.
                    hz.hzViewer.css('pointer-events', 'auto');
                    if (imgFullSize) imgFullSize.css('pointer-events', 'auto');

                    // Recheck image size to fix image zoom and position
                    posViewer();
                }
            }, options.showWhileLoading ? 0 : 10)

            cLog('checking for history permission');
            chrome.runtime.sendMessage({action:'getPermissionsContains', permissions: ['history']},
                function(hasPermission) {
                    if (hasPermission && srcDetails.url && !chrome.extension.inIncognitoContext) {
                        chrome.runtime.sendMessage({action:'addUrlToHistory', url:srcDetails.url});
                        // #881: add link url to history if available, this is needed to turn hovered links purple
                        let linkUrl = hz.currentLink?.prop('href');
                        if (linkUrl && linkUrl != srcDetails.url)
                            chrome.runtime.sendMessage({action:'addUrlToHistory', url:linkUrl});
                    }
                }
            );
        }

        function displayCaptionMiscellaneousDetails() {

            $('#hzAbove').remove();
            $('#hzBelow').remove();
            hzAbove = $('<div/>', {id:'hzAbove'}).css(hzAboveCss).css('pointer-events', 'none').prependTo(hz.hzViewer);
            hzBelow = $('<div/>', {id:'hzBelow'}).css(hzBelowCss).css('pointer-events', 'none').appendTo(hz.hzViewer);

            if (options.detailsLocation != "none") displayDetails();
            if (options.captionLocation != "none") displayCaptionMiscellaneous();
            // the space between the media & the captions is left only where there are some
            if (hzAbove.is(':empty')) hzAbove.css('margin-bottom', 0);
            if (hzBelow.is(':empty')) hzBelow.css('margin-top', 0);
        }

        function displayCaptionMiscellaneous() {
            let linkData = hz.currentLink.data();
            let caption = linkData.hoverZoomCaption;
            let miscellaneous = getTextSelected();

            if (caption || miscellaneous) {
                if (options.captionLocation === "above")
                    if (hzAbove.find('#hzCaptionMiscellaneous').length == 0)
                        hzCaptionMiscellaneous = $('<div/>', {id:'hzCaptionMiscellaneous'}).css(hzCaptionMiscellaneousCss).appendTo(hzAbove);
                if (options.captionLocation === "below")
                    if (hzBelow.find('#hzCaptionMiscellaneous').length == 0)
                        hzCaptionMiscellaneous = $('<div/>', {id:'hzCaptionMiscellaneous'}).css(hzCaptionMiscellaneousCss).appendTo(hzBelow);

                if (caption)
                    if (hzCaptionMiscellaneous.find('#hzCaption').length == 0)
                        $('<div/>', {id:'hzCaption', text:caption}).css(hzCaptionCss).appendTo(hzCaptionMiscellaneous);
                if (miscellaneous)
                    if (hzCaptionMiscellaneous.find('#hzMiscellaneous').length == 0)
                        $('<div/>', {id:'hzMiscellaneous', text:miscellaneous}).css(hzMiscellaneousCss).appendTo(hzCaptionMiscellaneous);
            }
        }

        function displayDetails() {
            let details = getSrcDetails(hz.currentLink);
            if (details) {
                if (options.detailsLocation === "above")
                    if (hzAbove.find('#hzDetails').length == 0)
                        hzDetails = $('<div/>', {id:'hzDetails'}).css(hzDetailsCss).appendTo(hzAbove);
                if (options.detailsLocation === "below")
                    if (hzBelow.find('#hzDetails').length == 0)
                        hzDetails = $('<div/>', {id:'hzDetails'}).css(hzDetailsCss).appendTo(hzBelow);
                if (options.showDetailFilename) {
                    if (hzDetails.find('#hzDetailFilename').length == 0)
                        $('<div/>', {id:'hzDetailFilename', text:details.filename, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailFilename').text(details.filename);
                }
                if (options.showDetailHost) {
                    if (hzDetails.find('#hzDetailHost').length == 0)
                        $('<div/>', {id:'hzDetailHost', text:details.host, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailHost').text(details.host);
                }
                if (options.showDetailLastModified) {
                    if (hzDetails.find('#hzDetailLastModified').length == 0)
                        $('<div/>', {id:'hzDetailLastModified', text:details.lastModified, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailLastModified').text(details.lastModified);
                }
                if (options.showDetailExtension) {
                    if (hzDetails.find('#hzDetailExtension').length == 0)
                        $('<div/>', {id:'hzDetailExtension', text:details.extension.toUpperCase(), class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailExtension').text(details.extension.toUpperCase());
                }
                if (options.showDetailContentLength) {
                    if (hzDetails.find('#hzDetailContentLength').length == 0)
                        $('<div/>', {id:'hzDetailContentLength', text:details.contentLength, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailContentLength').text(details.contentLength);
                }
                if (options.showDetailDuration) {
                    if (hzDetails.find('#hzDetailDuration').length == 0)
                        $('<div/>', {id:'hzDetailDuration', text:details.duration, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailDuration').text(details.duration);
                }
                if (options.showDetailScale) {
                    if (hzDetails.find('#hzDetailScale').length == 0)
                        $('<div/>', {id:'hzDetailScale', text:details.scale, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailScale').text(details.scale);
                }
                if (options.showDetailRatio) {
                    if (hzDetails.find('#hzDetailRatio').length == 0)
                        $('<div/>', {id:'hzDetailRatio', text:details.ratio, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailRatio').text(details.ratio);
                }
                if (options.showDetailDimensions) {
                    if (hzDetails.find('#hzDetailDimensions').length == 0)
                        $('<div/>', {id:'hzDetailDimensions', text:details.dimensions, class:'hzDetail'}).css(hzDetailCss).prependTo(hzDetails);
                    else
                        $('#hzDetailDimensions').text(details.dimensions);
                }
            }
        }

        function srcFullSizeOnError(e) {

            if (srcDetails.url === $(this).prop('src') || srcDetails.url === unescape($(this).prop('src'))) {
                let hoverZoomSrcIndex = hz.currentLink ? (hz.currentLink.data().hoverZoomSrcIndex || 0) : 0;

                removeMedias();

                // if "abortOnFirstError" flag is set to true then:
                // - do not try to load next possible source(s)
                // - in case of gallery, do not try to display next images & remove them from list
                if (hz.currentLink && hz.currentLink.data().abortOnFirstError) {
                    console.info('[HoverZoom] Failed to load source: ' + srcDetails.url + '\nAborting.');
                    if (hz.currentLink.data().hoverZoomGallerySrc && hz.currentLink.data().hoverZoomGallerySrc.length) {
                        hz.currentLink.data().hoverZoomGallerySrc = hz.currentLink.data().hoverZoomGallerySrc.slice(0, hz.currentLink.data().hoverZoomGalleryIndex);
                        hz.currentLink.data().hoverZoomGalleryIndex = 0;
                        hz.currentLink.data().hoverZoomSrc = hz.currentLink.data().hoverZoomGallerySrc[0];
                    }
                } else if (hz.currentLink && hoverZoomSrcIndex < hz.currentLink.data().hoverZoomSrc.length - 1) {
                    // if the link has several possible sources, try to load the next one that isn't banned
                    const sources = hz.currentLink.data().hoverZoomSrc;
                    do {
                        hoverZoomSrcIndex++;
                    } while (hoverZoomSrcIndex < sources.length - 1 && isImageBanned(hoverZoom.getFullUrl(sources[hoverZoomSrcIndex])));
                    hz.currentLink.data().hoverZoomSrcIndex = hoverZoomSrcIndex;
                    let nextSrc = hoverZoom.getFullUrl(sources[hoverZoomSrcIndex]);
                    if (isImageBanned(nextSrc)) {
                        cancelSourceLoading();
                        return;
                    }
                    console.info('[HoverZoom] Failed to load source: ' + srcDetails.url + '\nTrying next one: ' + nextSrc);
                    srcDetails.url = nextSrc;
                    clearTimeout(loadFullSizeImageTimeout);
                    loadFullSizeImageTimeout = setTimeout(loadFullSizeImage, 100);
                } else {
                    // no more sources to try
                    loading = false;
                    failedUrl = srcDetails.requestedUrl || srcDetails.url;
                    if (hz.hzLoader) {
                        if (options.displayImageLoader) {
                            hz.displayImgLoader('error');
                        } else {
                            hz.hzLoader.remove();
                            hz.hzLoader = null;
                        }
                    }
                    if (options.useSeparateTabOrWindowForUnloadableUrlsEnabled) {
                        // last attempt to display image in separate tab or window
                        console.info('[HoverZoom] Failed to load source: ' + srcDetails.url + ' in current window.\nTrying to load source in separate window or tab...');
                        if (options.useSeparateTabOrWindowForUnloadableUrls == 'window') {
                            openInWindow();
                        } else if (options.useSeparateTabOrWindowForUnloadableUrls == 'tab') {
                            openInTab(true); // do not focus tab
                        }
                    } else {
                        console.warn('[HoverZoom] Failed to load source: ' + srcDetails.url);
                    }
                }
            }
        }

        function hideCursor() {
            if (!hz.hzViewer) return;
            hz.hzViewer.css('cursor', 'none');
            hz.hzViewer.css('pointer-events', 'auto');
        }

        function showCursor() {
            if (!hz.hzViewer) return;
            hz.hzViewer.css('cursor', 'pointer');
            hz.hzViewer.css('pointer-events', 'none');
        }

        function cancelSourceLoading() {
            pendingKeyUpAction = null;
            if (viewerLocked) {
                return;
            }
            loading = false;
            failedUrl = null;
            hz.currentLink = null;
            clearTimeout(loadFullSizeImageTimeout);
            closeHoverZoomViewer();
        }

        function getTextSelected() {
            // remove carriage returns
            return window.getSelection().toString().replace(/\n/g, " "); // "&crarr;"
        }

        function getSrcDetails(link) {
            let details = {};
            if (!srcDetails.audio || srcDetails.video) {
                if (srcDetails.naturalWidth) details.dimensions = srcDetails.naturalWidth + 'x' + srcDetails.naturalHeight;
                if (srcDetails.naturalWidth) details.ratio = getImgRatio(srcDetails.naturalWidth, srcDetails.naturalHeight);
                let displayedWidth = imgFullSize.width() || imgFullSize[0].width;
                if (srcDetails.naturalWidth) details.scale = Math.round(100.0 * displayedWidth / srcDetails.naturalWidth) + '%';
            }

            // if video comes with distinct url for audio then extension = video's extension
            details.extension = getExtensionFromUrl(srcDetails.audio && !srcDetails.video ? srcDetails.audioUrl : srcDetails.url, srcDetails.video, srcDetails.playlist, srcDetails.audio);
            details.host = srcDetails.host;
            let filename = getFilename();
            if (filename) details.filename = filename;
            let duration = (srcDetails.audio && !srcDetails.video ? getDurationFromAudio() : getDurationFromVideo());
            if (duration) details.duration = duration.replace(/ /g, ':');

            const infos = additionalInfos.get(srcDetails.audio && !srcDetails.video ? srcDetails.audioUrl : srcDetails.url);
            if (infos) {
                details.contentLength = infos.contentLength;
                details.lastModified = infos.lastModified;
            }

            return details;
        }

        // try to display image's width/height as a "small" ratio (e.g: 4:3)
        // if not possible then simply display a float number
        function getImgRatio(w, h) {
            if (w == 0|| h == 0) return '';
            let redux = hz.reduceFraction(w, h);
            let wRedux = redux[0];
            let hRedux = redux[1];
            if (wRedux == w || hRedux == h || wRedux > 20 || hRedux > 20) return (w/h).toFixed(2);
            return wRedux + ':' + hRedux;
        }

        function prepareImgCaption(link) {
            logger.enterFunc();
            logger.info(link[0].outerHTML);

            var titledElement = null;
            if (link.attr('title')) {
                titledElement = link;
            } else {
                titledElement = link.find('[title]');
                if (!titledElement.length) {
                    titledElement = link.parents('[title]');
                }
            }
            if (titledElement && titledElement.length) {
                link.data().hoverZoomCaption = titledElement.attr('title');
            } else {
                var alt = link.attr('alt') || link.find('[alt]').attr('alt');
                if (alt && !/^\d+$/.test(alt)) {
                    link.data().hoverZoomCaption = alt;
                } else {
                    var ref = link.attr('ref') || link.find('[ref]').attr('ref');
                    if (ref && !/^\d+$/.test(ref)) {
                        link.data().hoverZoomCaption = ref;
                    }
                }
            }
        }

        // Callback function called by plugins after they finished preparing the links
        function imgLinksPrepared(links, name) {
            // If the extension is disabled or the site is excluded, we only need to know
            // whether the page action needs to be shown or not.
            if (!options.extensionEnabled || isExcludedSite()) {
                return;
            }

            if (links.length > 0) {
                cLog(name);
                cLog(links);
            }

            var showPageAction = false;
            links.each(function () {
                var link = $(this),
                    linkData = link.data();
                if (!linkData.hoverZoomSrc && !linkData.hoverZoomGallerySrc && !linkData.href && $.isEmptyObject(linkData.meta)) {
                    prepareImgLinksAsync(true);
                } else {
                    // Skip if the image has the same URL as the thumbnail.
                    if (linkData.hoverZoomSrc && linkData.hoverZoomSrc.length) {
                        var url = linkData.hoverZoomSrc[0],
                            skip = (link.is('img') && url === link.attr('src'));
                        if (!skip) {
                            link.find('img[src]').each(function () {
                                if (this.src === url) {
                                    skip = true;
                                }
                            });
                        }
                        if (skip) {
                            return;
                        }
                    }

                    // Avoid nested links
                    /*if (link.parents('.hoverZoomLink').length > 0) {
                        return;
                    }
                    link.find('.hoverZoomLink').removeClass('hoverZoomLink');*/

                    showPageAction = true;

                    link.addClass('hoverZoomLink');

                    // Convert URL special characters
                    /*var srcs = linkData.hoverZoomSrc;
                     for (var i=0; i<srcs.length; i++) {
                     srcs[i] = deepUnescape(srcs[i]);
                     }
                     linkData.hoverZoomSrc = srcs;*/
                    if (linkData.hoverZoomGallerySrc) {
                        if (!linkData.hoverZoomGalleryIndex)
                            linkData.hoverZoomGalleryIndex = 0;
                        linkData.hoverZoomGallerySrc = linkData.hoverZoomGallerySrc.map(function (srcs) {
                            return srcs.map(deepUnescape);
                        });
                        updateImageFromGallery(link);
                    } else if (linkData.hoverZoomSrc) {
                        linkData.hoverZoomSrc = linkData.hoverZoomSrc.map(deepUnescape);
                    }

                    linkData.hoverZoomSrcIndex = 0;

                    // Caption
                    if (options.captionLocation !== "none" && !options.ambilightEnabled && !linkData.hoverZoomCaption) {
                        prepareImgCaption(link);
                    }
                }
            });

            if (options.pageActionEnabled && !pageActionShown && showPageAction) {
                chrome.runtime.sendMessage({action:'showPageAction', enabled:options.extensionEnabled});
                pageActionShown = true;
            }
        }

        function prepareImgLinks() {
            clearTimeout(prepareImgLinksTimeout);
            prepareImgLinksTimeout = null;

            // wait until the page is visible
            if (document.hidden) {
                prepareImgLinksPending = true;
                return;
            }
            prepareImgLinksPending = false;

            cTime('prepareImgLinks');
            const startTime = performance.now();

            // Commented this out in version 2.9 for better performances. Keep an eye on it for potential side effects.
            //$('.hoverZoomLink').removeClass('hoverZoomLink').removeData('hoverZoomSrc');

            for (var i = 0; i < hoverZoomPlugins.length; i++) {
                if (!options.disabledPlugins.includes(hoverZoomPlugins[i].name.replace(/[^\w\-_]/g, '').toLowerCase())) {
                    // an error in a plugin must not prevent the next ones from running
                    try {
                        hoverZoomPlugins[i].prepareImgLinks(imgLinksPrepared);
                    } catch (e) {
                        console.warn(`[HoverZoom] Plugin ${hoverZoomPlugins[i].name} failed:`, e);
                    }
                }
            }

            if (options.alwaysPreload) {
                clearTimeout(preloadTimeout);
                preloadTimeout = setTimeout(() => hz.preloadImages(isImageBanned), 800);
            }

            prepareImgLinksDuration = performance.now() - startTime;
            cTimeEnd('prepareImgLinks');
        }

        // Zoom images that are displayed much smaller than their natural size.
        // They are checked when the mouse enters them, so there is no need to look for them in the whole page.
        function prepareDownscaledImage(event) {
            const img = event.target;
            if (!img || img.nodeName !== 'IMG' || !options.extensionEnabled || isExcludedSite()) return;

            // Excluded sites
            if (location.host === 'www.facebook.com') return;

            const link = $(img),
                data = link.data(),
                src = img.currentSrc || img.src;

            // Some sites reuse the same elements for other images
            if (data.hoverZoomDownscaledSrc && data.hoverZoomDownscaledSrc !== src) {
                const isGeneric = data.hoverZoomSrc?.length === 1 && data.hoverZoomSrc[0] === data.hoverZoomDownscaledSrc;
                link.removeData('hoverZoomDownscaledSrc');
                // a plugin may have prepared the image since then: its sources are kept
                if (isGeneric) {
                    link.removeClass('hoverZoomLink').removeData(['hoverZoomSrc', 'hoverZoomSrcIndex', 'hoverZoomCaption']);
                }
            }

            if (data.hoverZoomSrc || link.closest('.hoverZoomLink').length) return;

            // Don't process when the image is the only element on the page
            if (document.contentType.startsWith('image/') || img === document.body.firstChild) return;

            // Only zoom photos, to prevent zooming on images that are part of the site design
            if (!/^(https?|file):[^?#]+\.(jpe?g|jfif|webp|avif)([?#]|$)/i.test(src)) return;

            // skip image if displayed size is above 300 x 300 px, or if displayed size * 1.8 > natural size
            const width = img.clientWidth, height = img.clientHeight;
            if (!width || !height || width > 300 || height > 300) return;
            if (img.naturalWidth <= width * 1.8 && img.naturalHeight <= height * 1.8) return;

            data.hoverZoomDownscaledSrc = src;
            data.hoverZoomSrc = [src];
            data.hoverZoomSrcIndex = 0;
            if (options.captionLocation !== 'none' && !options.ambilightEnabled) {
                prepareImgCaption(link);
            }
            link.addClass('hoverZoomLink');
        }

        var prepareImgLinksDelay = 500,
            prepareImgLinksTimeout = null,
            prepareImgLinksRequestTime = 0, // when the pending scan was requested for the first time
            prepareImgLinksDuration = 0, // duration of the last scan
            prepareImgLinksPending = false; // true if a scan is needed as soon as the page is visible

        // Scan the page after a short delay. Each call postpones the scan, but not indefinitely: some pages never stop changing.
        // The longer a scan takes, the less often the page is scanned.
        function prepareImgLinksAsync(dontResetDelay) {
            if (!options.extensionEnabled || isExcludedSite()) {
                return;
            }
            if (!dontResetDelay) {
                prepareImgLinksDelay = 500;
            }
            const now = performance.now();
            if (prepareImgLinksTimeout === null) {
                prepareImgLinksRequestTime = now;
            }
            const maxDelay = Math.max(2000, 5 * prepareImgLinksDuration) - (now - prepareImgLinksRequestTime);
            clearTimeout(prepareImgLinksTimeout);
            prepareImgLinksTimeout = setTimeout(prepareImgLinks, Math.max(0, Math.min(maxDelay, Math.max(prepareImgLinksDelay, 2 * prepareImgLinksDuration))));
            prepareImgLinksDelay = Math.min(2 * prepareImgLinksDelay, 1000);
        }

        function deepUnescape(url) {
            try {
                return deepUnescapeUtf8(url);
            } catch {
                return url; // not encoded in UTF-8
            }
        }

        function deepUnescapeUtf8(url) {
            var ueUrl = unescape(encodeURIComponent(url));
            while (url !== ueUrl) {
                url = ueUrl;
                ueUrl = unescape(url);
            }
            return decodeURIComponent(escape(url));
        }

        // called when the page is loaded, then each time the options are modified
        function applyOptions() {
            webSiteExcluded = null; // list of sites may have changed
            pageActionShown = false;
            init();
            if (!options.extensionEnabled || isExcludedSite()) {
                viewerLocked = false;
                fullZoomKeyDown = false;
                closeHoverZoomViewer(true);
            }
        }

        var webSiteExcluded = null;
        var webSiteExcludedHref = null;

        function isExcludedSite() {
            // The result is kept until the url changes (a site can be excluded for some paths only) or the options are modified
            if (webSiteExcluded === null || webSiteExcludedHref !== location.href) {
                webSiteExcludedHref = location.href;
                webSiteExcluded = isExcludedUrl(location.href, options);
            }
            return webSiteExcluded;
        }

        function loadOptions() {
            optionsStorageGet({...factorySettings, ...newActionKeys}).then((result) => {
                assignNewActionKeys(result);
                options = result;
                applyOptions();
            })
        }

        // urls of images, videos or audio tracks that must not be zoomed again
        let bannedUrls = {};

        // get list of banned urls, then keep it up to date: it is shared by all pages
        function loadBannedImages() {
            localStorageGet('HoverZoomBannedUrls').then((result) => {
                bannedUrls = readBanlist(result.HoverZoomBannedUrls);
            });
            chrome.storage.onChanged.addListener((changes, area) => {
                if (area === 'local' && changes.HoverZoomBannedUrls) {
                    bannedUrls = readBanlist(changes.HoverZoomBannedUrls.newValue);
                }
            });
        }

        // check if url of image, video or audio track belongs to ban list
        function isImageBanned(url) {
            return Boolean(url) && Object.hasOwn(bannedUrls, url.replace(/\.audio$/, ''));
        }

        // deals with messages sent by background.js
        function onMessage(message, sender, sendResponse) {
            if (message.action === 'optionsChanged') {
                options = message.options;
                applyOptions();
            } else if (message.action === 'openPageGallery') { // sent by the popup to the main frame
                openPageGallery();
                sendResponse();
            }
        }

        const observer = new MutationObserver(windowOnDOMMutation);

        function bindObserver() {
            observer.observe(document.body, { childList: true, subtree: true });
        }

        function unbindObserver() {
            observer.disconnect();
        }

        // Some websites remove the viewer from the page when navigating
        function forgetRemovedViewer() {
            if (hz.hzViewer && !hz.hzViewer[0].isConnected) {
                closeViewerNow();
                hz.hzViewer = null;
            }
        }

        function windowOnDOMMutation(mutations) {
            forgetRemovedViewer();
            let linksAdded = false, jsactionAdded = false;
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (node.nodeType !== Node.ELEMENT_NODE) continue;
                    // links or images, except those of the viewer
                    linksAdded = linksAdded || ((node.nodeName === 'A' || node.nodeName === 'IMG' || node.querySelector('a, img') !== null)
                        && !node.closest('#hzViewer, #hzLoader'));
                    jsactionAdded = jsactionAdded || node.hasAttribute('jsaction') || node.querySelector('[jsaction]') !== null;
                    if (linksAdded && jsactionAdded) break;
                }
            }
            if (linksAdded) prepareImgLinksAsync();
            if (jsactionAdded) bindJsaction();
        }

        function windowOnLoad(event) {
            prepareImgLinksAsync();
        }

        var lastScrollTop = 0;
        var deltaMin = 1000;
        var eventsBound = false;

        // Events must be bound only once, otherwise they would be handled several times after the options are modified.
        // Handlers check by themselves whether the extension is enabled or not.
        function bindEvents() {
            if (eventsBound) {
                return;
            }
            eventsBound = true;

            bindObserver();
            wnd.on('load',windowOnLoad).scroll(cancelSourceLoading).blur(releaseHeldKeys).blur(cancelSourceLoading);

            // to deal with lazy loading : prepare imgs links when user scrolls down more than deltaMin pixels, even if no node inserted
            // for instance, on TripAdvisor:
            // img's src placeholder is replaced by real img url stored in data-lazyurl as user scrolls down
            $(document).on('scroll mousewheel', function() {
                let scrollTop = window.scrollY || document.documentElement.scrollTop; // Credits: "https://github.com/qeremy/so/blob/master/so.dom.js#L426"
                if (scrollTop < lastScrollTop) {
                    lastScrollTop = scrollTop < 0 ? 0 : scrollTop; // For Mobile or negative scrolling
                } else if (scrollTop > lastScrollTop + deltaMin) {
                    lastScrollTop = scrollTop < 0 ? 0 : scrollTop; // For Mobile or negative scrolling
                    prepareImgLinksAsync();
                }
            });

            // needed when navigating galleries fullscreen
            $(document).on('click', function() { prepareImgLinksAsync(); });
            $(document).mouseup(function() { prepareImgLinksAsync(); });
            $(document).on('mouseover', prepareDownscaledImage);

            $(document).contextmenu(documentContextMenu);
            $(document).mousemove(documentMouseMove).mousedown(documentMouseDown).mouseleave(cancelSourceLoading);
            $(document).on('mouseup', function(event) { documentMouseUp(event); })
            $(document).keydown(documentOnKeyDown).keyup(documentOnKeyUp);
            window.addEventListener('wheel', documentOnMouseWheel, {passive: false});
            $(document).on('visibilitychange', () => {
                // don't pass the event as 'now': a tab switch must not force-close a locked viewer
                if (options.zoomVideos) closeHoverZoomViewer();
                if (!document.hidden && prepareImgLinksPending) prepareImgLinksAsync();
            });

            bindJsaction();
        }

        // jsaction hides binding performed at document level by HZ+ in bindEvents() function, so some extra bindings are needed
        // note: jsaction is used by Google Maps (at least)
        function bindJsaction() {
            $('[jsaction*=mousemove]').each(function() {
                //if (getEventListeners(this)['mousemove'] == undefined) // only works in Chrome console
                if ($._data(this, 'events') == undefined || $._data(this, 'events')['mousemove'] == undefined)
                    $(this).on('mousemove', documentMouseMove);
            });

            $('[jsaction*=keyup]').each(function() {
                if ($._data(this, 'events') == undefined || $._data(this, 'events')['keyup'] == undefined)
                    $(this).on('keyup', documentOnKeyUp);
            });
        }

        function documentOnMouseWheel(event) {
            if (!imgFullSize) { return; }

            var now = Date.now();
            var link = hz.currentLink, data = link ? link.data() : null;

            if (options.galleriesMouseWheel && !viewerLocked && data && data.hoverZoomGallerySrc && data.hoverZoomGallerySrc.length > 1) {
                event.preventDefault();
                if (now - lastScrollTime < options.scrollWheelCooldown) {
                    return;
                }
                lastScrollTime = now;
                if (event.deltaY < 0) {
                    rotateGalleryImg(-1);
                } else {
                    rotateGalleryImg(1);
                }
            } else if (viewerLocked) {
                event.preventDefault();
                let stepInit = 0.1 / (1.0 + Math.floor(Math.max(srcDetails.naturalWidth, srcDetails.naturalHeight) / 1000.0));
                let step = zoomFactor < 2 ? stepInit : stepInit * Math.floor(zoomFactor);
                if (plusKeyDown || arrowUpKeyDown) {
                    zoomSpeedFactor *= 2.0;
                }
                if (minusKeyDown || arrowDownKeyDown) {
                    zoomSpeedFactor *= 0.5;
                }
                step *= zoomSpeedFactor * options.zoomSpeed;
                zoomFactor = zoomFactor + (event.deltaY < 0 ? 1 : -1) * step;
                zoomFactor = Math.max(Math.min(zoomFactor, 10), stepInit);
                posViewer();
                panLockedViewer(event);
            } else if (!options.disableMouseWheelForVideo) {
                var video = hz.hzViewer ? hz.hzViewer.find('video').get(0) : null;
                if (video) {
                    event.preventDefault();
                    if (now - lastScrollTime < options.scrollWheelCooldown) {
                        return;
                    }
                    lastScrollTime = now;
                    if (event.deltaY < 0) {
                        changeVideoPosition(-parseInt(options.videoPositionStep));
                    } else {
                        changeVideoPosition(parseInt(options.videoPositionStep));
                    }
                }
            }
        }

        // lock the displayed media, or adjust its zoom factor if it is already locked
        function toggleLock(event) {
            const zoomFactorDefault = parseInt(options.zoomFactor);
            const useZoomFactor = options.lockImageZoomFactorEnabled;
            const width = imgFullSize.width() || imgFullSize[0].width;
            const zoomFactorFit = width / srcDetails.naturalWidth;
            if (!viewerLocked) {
                const zoomDefaultEnabled = options.lockImageZoomDefaultEnabled;

                if (zoomDefaultEnabled) {
                    zoomFactor = useZoomFactor ? zoomFactorDefault : 1;
                } else {
                    zoomFactor = zoomFactorFit;
                }
                zoomFactorSrc = srcDetails.naturalSrc;
                lockViewer();
            } else {
                // image is zoomed to default or 100%, then it is fitted on screen
                const zoomFactorFull = useZoomFactor ? zoomFactorDefault : 1;
                zoomFactor = zoomFactor === zoomFactorFull ? fitZoomFactor : zoomFactorFull;

                posViewer();
                panLockedViewer(event);
            }
        }

        // True if the key event comes from an element the user is typing in: form fields, rich text editors
        // (contenteditable) and fields that live in a shadow DOM, for which event.target is only the host element.
        function isTypingEvent(event) {
            const nativeEvent = event.originalEvent || event;
            const target = (nativeEvent.composedPath && nativeEvent.composedPath()[0]) || event.target;
            if (!target || target.nodeType !== Node.ELEMENT_NODE) {
                return false;
            }
            return ['INPUT','TEXTAREA','SELECT'].includes(target.tagName) || target.isContentEditable;
        }

        // True if the key is pressed along with a modifier key, e.g. Ctrl+E.
        // The modifier key doesn't count if it is the action key, as it is held down to display images.
        // keys & clicks simulated by the page itself don't trigger the actions of the extension
        function isUserEvent(event) {
            return (event.originalEvent || event).isTrusted !== false;
        }

        function isModifiedKey(event) {
            return (event.ctrlKey && options.actionKey !== 17)
                || (event.altKey && options.actionKey !== 18)
                || (event.metaKey && options.actionKey !== 91);
        }

        function documentOnKeyDown(event) {
            if (isExcludedSite() || isTypingEvent(event) || !isUserEvent(event)) {
                return;
            }

            const keyCode = event.which;
            // keys pressed along with Ctrl, Alt or Meta are left to the browser (Ctrl+Z, Ctrl+X...), unless they are such keys themselves
            const plainKey = !isModifiedKey(event) || [16, 17, 18, 91].includes(keyCode);
            if (!event.repeat) {
                pendingKeyUpAction = (imgFullSize && keyCode && plainKey) ? keyCode : null;
            }

            // Toggle key is pressed down (auto-repeat is ignored, otherwise the extension would be toggled continuously)
            if (keyCode === options.toggleKey && (!isModifiedKey(event) || [16, 17, 18, 91].includes(keyCode)) && !event.originalEvent?.repeat) {
                if (toggleExtension()) {
                    return false;
                }
            }

            // Action key (zoom image) is pressed down
            if (keyCode === options.actionKey && plainKey && !actionKeyDown) {
                actionKeyDown = true;
                $(this).mousemove();
                if (loading || imgFullSize) {
                    return false;
                }
            }

            // Full zoom key is pressed down
            if (keyCode === options.fullZoomKey && plainKey && !fullZoomKeyDown) {
                startFullZoom();
                if (imgFullSize) {
                    return false;
                }
            }

            // close key (close zoomed image) is pressed down
            // => zoomed image is closed immediately
            if (keyCode === options.closeKey && plainKey && (hideHelp() || closeViewerNow())) {
                return false;
            }

            // hide key (hide zoomed image) is pressed down
            // => zoomed image remains hidden until key is released
            if (keyCode === options.hideKey && plainKey && !hideKeyDown) {
                startHiding();
                if (imgFullSize) {
                    return false;
                }
            }

            // the following keys are processed only if an image is displayed
            if (imgFullSize) {
                // Cancels event if an action key is held down (auto-repeat may trigger additional events)
                if (plainKey && (keyCode === options.actionKey ||
                    keyCode === options.fullZoomKey ||
                    keyCode === options.hideKey)) {
                    return false;
                }
                const action = getViewerAction(keyCode);
                if (action && !actionsOnKeyUp.includes(action) && !isModifiedKey(event)) {
                    viewerActions[action](event);
                    return false;
                }
                // "?" key is pressed, its position depends on the keyboard layout
                if (event.key === '?') {
                    toggleHelp();
                    return false;
                }
                // "+" key is pressed
                if (event.which == 107) {
                    event.preventDefault();
                    plusKeyDown = true;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                    return false;
                }
                // "-" key is pressed
                if (event.which == 109) {
                    event.preventDefault();
                    minusKeyDown = true;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                    return false;
                }
                // "Arrow Up" key is pressed
                if (event.which == 38) {
                    event.preventDefault();
                    arrowUpKeyDown = true;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                    return false;
                }
                // "Arrow Down" key is pressed
                if (event.which == 40) {
                    event.preventDefault();
                    arrowDownKeyDown = true;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                    return false;
                }
            }
        }

        function changeVideoPosition(amount) {
            const video = hz.hzViewer.find('video').get(0);
            if (video && video.currentTime) {
                video.currentTime = Math.max(video.currentTime + amount, 0);
            }
        }

        // Display the previous (direction = -1) or the next (direction = 1) media of the gallery.
        // If there is no gallery then change the position of the video.
        function goToNextMedia(direction) {
            const gallery = hz.currentLink ? hz.currentLink.data().hoverZoomGallerySrc : null;
            if (gallery && gallery.length > 1) {
                rotateGalleryImg(direction);
            } else {
                changeVideoPosition(direction * parseInt(options.videoPositionStep));
            }
        }

        // keys released in another window are never seen here: they are considered released when the page loses the focus
        function releaseHeldKeys() {
            const wasFullZoom = fullZoomKeyDown;
            actionKeyDown = false;
            fullZoomKeyDown = false;
            plusKeyDown = minusKeyDown = arrowUpKeyDown = arrowDownKeyDown = false;
            zoomSpeedFactor = 1;
            if (hideKeyDown) stopHiding();
            // a locked viewer stays open: it gets back its usual size, position & captions
            if (wasFullZoom && viewerLocked && imgFullSize) posViewer();
        }

        function documentOnKeyUp(event) {
            if (isExcludedSite() || !isUserEvent(event)) {
                return;
            }

            const keyCode = event.which;
            // in a text field, keys that are released only end what they started outside of it
            if (isTypingEvent(event)) {
                if (keyCode === options.actionKey && actionKeyDown) {
                    actionKeyDown = false;
                    closeHoverZoomViewer();
                }
                // the viewer gets back its usual size and position, as when these keys are released outside of the text field
                if (keyCode === options.fullZoomKey && fullZoomKeyDown) {
                    fullZoomKeyDown = false;
                    $(this).mousemove();
                }
                if (keyCode === options.hideKey && hideKeyDown) {
                    stopHiding();
                    $(this).mousemove();
                }
                // keys that change the zoom speed (+, -, Arrow Up & Down) are released too
                if ([107, 109, 38, 40].includes(keyCode)) {
                    if (keyCode == 107) plusKeyDown = false;
                    if (keyCode == 109) minusKeyDown = false;
                    if (keyCode == 38) arrowUpKeyDown = false;
                    if (keyCode == 40) arrowDownKeyDown = false;
                    zoomSpeedFactor = 1;
                }
                if (pendingKeyUpAction === keyCode) pendingKeyUpAction = null;
                return;
            }
            const isPendingKeyUp = pendingKeyUpAction === keyCode;
            if (isPendingKeyUp) {
                pendingKeyUpAction = null;
            }

            // Action key (zoom image) is released
            if (keyCode === options.actionKey) {
                actionKeyDown = false;
                closeHoverZoomViewer();
            }
            // Full zoom key is released
            if (keyCode === options.fullZoomKey) {
                fullZoomKeyDown = false;
                $(this).mousemove();
            }
            // Hide key is released, after it hid the media (not pressed along with Ctrl, for example)
            if (keyCode === options.hideKey && hideKeyDown) {
                stopHiding();
                $(this).mousemove();
            }
            // the following keys are processed only if an image is displayed
            if (imgFullSize) {
                const action = getViewerAction(keyCode);
                if (isPendingKeyUp && !isModifiedKey(event) && actionsOnKeyUp.includes(action)) {
                    viewerActions[action](event);
                    return false;
                }
                // "+" key is released
                if (event.which == 107) {
                    event.preventDefault();
                    plusKeyDown = false;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                }
                // "-" key is released
                if (event.which == 109) {
                    event.preventDefault();
                    minusKeyDown = false;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                }
                // "Arrow Up" key is released
                if (event.which == 38) {
                    event.preventDefault();
                    arrowUpKeyDown = false;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                }
                // "Arrow Down" key is released
                if (event.which == 40) {
                    event.preventDefault();
                    arrowDownKeyDown = false;
                    zoomSpeedFactor = 1; // reset zoom speed factor on locked images & videos
                }
            }
        }

        function getExtensionFromUrl(url, video, playlist, audio) {
            let fullurl = url;
            // remove trailing / & trailing query
            url = url.replace(/\/$/, '').split(/[\?!#&]/)[0];
            // extract filename
            let filename = url.split('/').pop().split(':')[0].replace(regexForbiddenChars, '');
            let ext = (filename.lastIndexOf('.') === -1 ? '' : filename.substr(filename.lastIndexOf('.') + 1));
            if (ext == '' || ext.length > 5) {
                // try to guess correct extension
                if (!video && !playlist && !audio) ext = 'jpg'; // default image extension
                if (playlist) ext = 'm3u8'; // default playlist extension
                if (video) {
                    if (fullurl.indexOf('mp4') !== -1) ext = 'mp4';
                    else if (fullurl.indexOf('webm') !== -1) ext = 'webm';
                    else ext = 'video';
                }
                if (audio) {
                    ext = 'mp3';
                }
            }
            return ext;
        }

        function getHostFromUrl(url) {
            var host = '';
            if (url.indexOf('://') > -1) {
                host = url.replace(/.+:\/\/([^\/]*).*/, '$1');
            } else {
                host = window.location.host;
            }
            var aHost = host.split('.'),
                maxItems = 2;
            if (aHost.length > 2) {
                var preTld = aHost[aHost.length - 2];
                if (preTld == 'co' || preTld == 'com' || preTld == 'net' || preTld == 'org') {
                    maxItems = 3;
                }
            }
            while (aHost.length > maxItems) {
                aHost.shift();
            }
            return aHost.join('.');
        }

        // Return the url to open in a new tab or window.
        // Browsers display images & pages by themselves. Other medias are displayed by the viewer of the extension,
        // as they may have several sources and their volume must be set.
        // Extension pages can't be displayed in incognito windows, so the browser's own player is used there.
        function getViewerUrl() {
            const isAudio = srcDetails.audio && !srcDetails.video;
            const isFacebookDownload = srcDetails.url.indexOf('facebook.com/photo/download') !== -1; // would be downloaded instead of displayed
            if (chrome.extension.inIncognitoContext && isFacebookDownload) {
                // a page that only displays the image is made for it
                const html = '<img src="' + srcDetails.url.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">';
                return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
            }
            if (chrome.extension.inIncognitoContext || !(srcDetails.video || srcDetails.playlist || isAudio || isFacebookDownload)) {
                return isAudio ? srcDetails.audioUrl : srcDetails.url;
            }
            const params = new URLSearchParams();
            if (srcDetails.playlist) params.set('stream', srcDetails.url);
            else if (srcDetails.video) params.set('video', srcDetails.url);
            else if (!isAudio) params.set('image', srcDetails.url);
            if (srcDetails.audioUrl) params.set('audio', srcDetails.audioUrl);
            if (srcDetails.audioMuted) params.set('audiomuted', '1');
            return chrome.runtime.getURL('html/viewer.html') + '#' + params;
        }

        // Open the displayed media in a new window, centered, whose dimensions match those of the media
        function openInWindow() {
            chrome.runtime.sendMessage({action:'getItem', id:'popupBorder'}, function (popupBorder) {
                popupBorder = popupBorder || {width:16, height:39};
                let width = srcDetails.naturalWidth;
                let height = srcDetails.naturalHeight;
                if (!width || !height) {
                    // audio alone: dimensions of 'images/spectrogram.png'
                    width = 640;
                    height = 360;
                }

                // If media is bigger than screen, adjust window dimensions to match its aspect ratio
                const scale = Math.min(1, (screen.availWidth - popupBorder.width) / width, (screen.availHeight - popupBorder.height) / height);
                const windowWidth = Math.round(width * scale) + popupBorder.width;
                const windowHeight = Math.round(height * scale) + popupBorder.height;

                chrome.runtime.sendMessage({
                    action:'openViewWindow',
                    createData:{
                        url:getViewerUrl(),
                        width:windowWidth,
                        height:windowHeight,
                        // 'availTop' & 'availLeft' aren't 0 if the browser is on the second screen
                        top:(screen.availTop || 0) + Math.round((screen.availHeight - windowHeight) / 2),
                        left:(screen.availLeft || 0) + Math.round((screen.availWidth - windowWidth) / 2),
                        type:'popup',
                        incognito:chrome.extension.inIncognitoContext
                    }
                });
            });
        }

        // Open the displayed media in a new tab
        function openInTab(background) {
            chrome.runtime.sendMessage({
                action:'openViewTab',
                createData:{
                    url:getViewerUrl(),
                    active:!background
                }
            });
        }

        // Find images similar to the displayed one, in a new tab
        function searchImage() {
            if (!imgFullSize.is('img:not(.hzPlaceholder)')) return;
            // only the url of the image is sent, so it must be reachable
            if (!/^https?:/.test(srcDetails.url)) {
                showToast('msgSearchImpossible', 3000);
                return;
            }
            const engine = searchEngines[options.searchEngine] || searchEngines.google;
            chrome.runtime.sendMessage({action:'openTab', url:engine.url + encodeURIComponent(srcDetails.url)});
        }

        // Display all the images of the page in a new tab
        function openPageGallery() {
            // pages of the extension can't be displayed in private windows
            if (chrome.extension.inIncognitoContext) {
                showToast('msgGalleryPrivate', 3000);
                return;
            }
            const items = getPageGallery();
            if (!items.length) {
                showToast('msgGalleryEmpty', 3000);
                return;
            }
            chrome.runtime.sendMessage({action:'openPageGallery', items:items});
        }

        // Return all the images & videos of the page that can be zoomed
        function getPageGallery() {
            const items = new Map(); // by url, as the same image is often found several times
            $('.hoverZoomLink').each(function() {
                const data = $(this).data();
                const thumb = this.nodeName === 'IMG' ? this : this.querySelector('img');
                const sources = options.enableGalleries && data.hoverZoomGallerySrc ? data.hoverZoomGallerySrc : [data.hoverZoomSrc];
                sources.forEach((urls, i) => {
                    if (!Array.isArray(urls)) return;
                    const allowed = urls.filter(src => src && !isImageBanned(hoverZoom.getFullUrl(src))); // banned media are left out, as when they are hovered
                    if (!allowed.length) return;
                    const url = hoverZoom.getFullUrl(allowed[0]); // the type is the one of the first media that is kept
                    const redditVideo = url.match(/^https?:\/\/v\.redd\.it\/(\w+)/);
                    const type = isPlaylistLink(url) || redditVideo ? 'stream' : isVideoLink(url) ? 'video' : isAudioLink(url) ? 'audio' : 'image';
                    const candidates = redditVideo ? [`https://v.redd.it/${redditVideo[1]}/HLSPlaylist.m3u8`] :
                        allowed
                            .map(src => hoverZoom.getFullUrl(src).replace(/\.video(_.*)?$|\.audio$/, '')) // see 'getVideoAudioSubtitlesFromUrl'
                            .filter(src => /^https?:/.test(src));
                    if (!candidates.length || items.has(candidates[0])) return;
                    items.set(candidates[0], {
                        urls: candidates,
                        type: type,
                        thumb: i === 0 && thumb && /^https?:/.test(thumb.currentSrc) ? thumb.currentSrc : '',
                        caption: String(data.hoverZoomGalleryCaption?.[i] || data.hoverZoomCaption || '')
                    });
                });
            });
            return [...items.values()];
        }

        // Display the list of available keys, or hide it. Return false if it was hidden.
        function toggleHelp() {
            if (hideHelp()) return false;
            const help = $('<div/>', {id:'hzHelp', role:'dialog', 'aria-label':chrome.i18n.getMessage('optPageActionKeys')}).css(helpCss);
            for (const key of actionKeys) {
                if (!options[key]) continue;
                const name = key[0].toUpperCase() + key.substring(1);
                $('<span/>', {text:getKeyName(options[key])}).css(helpKeyCss).appendTo(help);
                $('<span/>', {text:chrome.i18n.getMessage(`opt${name}Title`)}).css(helpTextCss).appendTo(help);
            }
            help.appendTo(document.body);
            return true;
        }

        // Return true if it was displayed
        function hideHelp() {
            const help = $('#hzHelp');
            help.remove();
            return help.length > 0;
        }

        // infos received from servers, by url
        const additionalInfos = new Map();

        // Get size & modification date from the server of the media, only if they are displayed
        function getAdditionalInfosFromServer(url) {
            if (options.detailsLocation === 'none' || options.ambilightEnabled || !(options.showDetailContentLength || options.showDetailLastModified)) return;
            if (!/^https?:/.test(url) || additionalInfos.has(url)) return;
            additionalInfos.set(url, {});

            chrome.runtime.sendMessage({
                action: 'ajaxGetHeaders',
                url: url
            }, function(response) {
                if (response == null) {
                    additionalInfos.delete(url); // asked again the next time the media is displayed
                    return;
                }
                additionalInfos.set(url, parseHeaders(response.headers));
                posViewer();
            });
        }

        // extract content-Length & Last-Modified values from headers
        function parseHeaders(headers) {
            let infos = {}
            let contentLength = headers["content-length"];
            if (contentLength) {
                if (!isNaN(contentLength) && contentLength > 0) {
                    contentLength /= 1024;
                    if (contentLength < 1000) infos.contentLength = (contentLength).toFixed(0) + ' KB';
                    else infos.contentLength = (contentLength / 1024).toFixed(1) + ' MB';
                }
            }
            let lastModified = headers["last-modified"];
            if (lastModified && lastModified.indexOf('01 Jan 1970') === -1) infos.lastModified = lastModified;
            return infos;
        }

        //stackoverflow.com/questions/49474775/chrome-65-blocks-cross-origin-a-download-client-side-workaround-to-force-down
        function forceDownload(blob, filename) {
          var a = document.createElement('a');
          a.download = filename;
          a.href = blob;
          a.click();
        }

        // Return the text copied to the clipboard as a filename, followed by the extension of the original filename.
        // Return the original filename if the clipboard is empty or can't be read.
        async function getFilenameFromClipboard(filename) {
            let name = '';
            try {
                name = await navigator.clipboard.readText();
            } catch (e) {
                cLog(e);
            }
            name = name.replace(regexSpecialChars, ' ').replace(regexForbiddenChars, '_').trim().substring(0, 200);
            if (!name) return filename;
            const extension = filename.match(/\.\w{1,5}$/)?.[0] || '';
            return name.toLowerCase().endsWith(extension.toLowerCase()) ? name : name + extension;
        }

        async function downloadResource(url, filename) {
            cLog('download: ' + url);
            if (!filename) filename = url.split('\\').pop().split('/').pop();
            if (options.useClipboardNameWhenSaving) filename = await getFilenameFromClipboard(filename);
            if (filename.startsWith('.')) filename = 'download' + filename;
            // prefix with download folder if needed
            if (options.downloadFolder) {
                cLog('options.downloadFolder: ' + options.downloadFolder);
                let downloadFolder = options.downloadFolder;
                filename = downloadFolder + filename;
                cLog('filename: ' + filename);
            }

            // pixiv.net: use "blob" workaround as regular download always fails
            if (url.indexOf('//i.pximg.net/') !== -1) {
                chrome.runtime.sendMessage({action: 'downloadFileBlob',
                                            url: url,
                                            filename: filename,
                                            conflictAction: 'uniquify'});
            } else { // all sites except pixiv.net
                // 1st attempt to download file (Chrome API)
                chrome.runtime.sendMessage({action: 'downloadFile',
                                            url: url,
                                            filename: filename,
                                            conflictAction: 'uniquify'},
                                            function (downloadKO) {
                                                if (downloadKO === true) {
                                                    // 2nd attempt (blob + Chrome API)
                                                    chrome.runtime.sendMessage({action: 'downloadFileBlob',
                                                                                url: url,
                                                                                filename: filename,
                                                                                conflictAction: 'uniquify'});
                                                }
                                            });
            }
        }

        // 5 types of media can be saved to disk: image, video, audio, playlist, subtitles
        const fileMedias = {
            IMG : "IMG",
            VIDEO : "VIDEO",
            AUDIO : "AUDIO",
            PLAYLIST : "PLAYLIST",
            SUBTITLES : "SUBTITLES"
        }

        // return filename without knowing type of media displayed
        function getFilename() {

            let filename = getFilenameByMedia(fileMedias.IMG, false);
            if (filename) return filename;
            filename = getFilenameByMedia(fileMedias.VIDEO, false);
            if (filename) return filename;
            filename = getFilenameByMedia(fileMedias.AUDIO, false);
            if (filename) return filename;
            filename = getFilenameByMedia(fileMedias.PLAYLIST, false);
            if (filename) return filename;
            filename = getFilenameByMedia(fileMedias.SUBTITLES, false);
            if (filename) return filename;
            return '';
        }

        function replaceOriginalFilename(filename) {
            if (options.replaceOriginalFilename) {
                if (filename.indexOf('.') !== -1) filename = filename.replace(/(.*)\.(.*)/, `${options.downloadFilename}.$2`);
                else filename = options.downloadFilename;
            }
            return filename;
        }

        // return original or download filename according to type of media in param
        function getFilenameByMedia(fileMedia, download = true) {

            let src, filename;
            switch (fileMedia) {
                case fileMedias.IMG:
                    if (!hz.hzViewer) return undefined;
                    let img = hz.hzViewer.find('img:not(.hzPlaceholder)').get(0);
                    if (!img) return undefined;
                    src = img.src;
                    // remove trailing / & trailing query
                    src = src.replace(/\/$/, '').split(/[\?!#&]/)[0];
                    // extract filename
                    filename = src.split('/').pop().split(':')[0].replace(regexForbiddenChars, '');
                    if (filename === '') {
                        filename = 'image';
                    }
                    if (download) {
                        filename = replaceOriginalFilename(filename);
                        if (filename.indexOf('.') === -1) filename = filename + '.jpg'; // add default extension for download
                    }
                    return filename;

                case fileMedias.VIDEO:
                    if (!hz.hzViewer) return undefined;
                    let video = hz.hzViewer.find('video').get(0);
                    if (!video) return undefined;
                    src = video.src;
                    if (src.startsWith('blob:')) return undefined;
                    // remove trailing / & trailing query
                    src = src.replace(/\/$/, '').split(/[\?!#&]/)[0];
                    // extract filename
                    filename = src.split('/').pop().split(':')[0].replace(regexForbiddenChars, '');
                    if (filename === '') {
                        filename = 'video';
                    }
                    if (download) {
                        filename = replaceOriginalFilename(filename);
                        if (filename.indexOf('.') === -1) filename = filename + '.mp4'; // add default extension for download
                    }
                    return filename;

                case fileMedias.AUDIO:
                    if (!hz.hzViewer) return undefined;
                    let audio = hz.hzViewer.find('audio').get(0);
                    if (!audio) return undefined;
                    src = audio.src;
                    // remove trailing / & trailing query
                    src = src.replace(/\/$/, '').split(/[\?!#&]/)[0];
                    // extract filename
                    filename = src.split('/').pop().split(':')[0].replace(regexForbiddenChars, '');
                    if (filename === '') {
                        filename = 'audio';
                    }
                    if (download) {
                        filename = replaceOriginalFilename(filename);
                        if (filename.indexOf('.') === -1) filename = filename + '.mp4'; // add default extension for download
                    }
                    return filename;

                case fileMedias.PLAYLIST:
                    if (!hz.hzViewer) return undefined;
                    if (!srcDetails.playlist) return undefined;
                    src = srcDetails.url;
                    // remove trailing / & trailing query
                    src = src.replace(/\/$/, '').split(/[\?!#&]/)[0];
                    // extract filename
                    filename = src.split('/').pop().split(':')[0].replace(regexForbiddenChars, '');
                    if (download) {
                        filename = replaceOriginalFilename(filename);
                        filename = 'playlist-' + filename;
                        if (filename.indexOf('.') === -1) filename = filename + '.m3u8'; // add default extension for download
                    }
                    return filename;

                case fileMedias.SUBTITLES:
                    if (!hz.hzViewer) return undefined;
                    if (!srcDetails.subtitlesUrl) return undefined;
                    src = srcDetails.subtitlesUrl;
                    // remove trailing / & trailing query
                    src = src.replace(/\/$/, '').split(/[\?!#&]/)[0];
                    // extract filename
                    filename = src.split('/').pop().split(':')[0].replace(regexForbiddenChars, '');
                    if (download) {
                        filename = replaceOriginalFilename(filename);
                        filename = 'subtitles-' + filename;
                        if (filename.indexOf('.') === -1) filename = filename + '.txt'; // add default extension for download
                    }
                    return filename;
            }
            return '';
        }

        function lockViewer() {
            viewerLocked = true;
            displayFullSizeImage();
        }

        // true if the media is rotated by a quarter turn, so its width & height are swapped on screen
        function isSideways() {
            return rotation % 180 !== 0;
        }

        // width of the media as displayed on screen
        function getDisplayedWidth() {
            return isSideways() ? imgFullSize[0].offsetHeight : imgFullSize[0].clientWidth;
        }

        // the media is rotated first, then it is flipped as it appears on screen
        function getMediaTransform() {
            const scaleX = (flip === 1 || flip === 2) ? -1 : 1;
            const scaleY = (flip === 2 || flip === 3) ? -1 : 1;
            return `scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`;
        }

        // apply rotation & flip to the displayed media, then adjust size & position of the viewer
        function updateMediaTransform() {
            if (!imgFullSize) return;
            imgFullSize.css('transform', rotation || flip ? getMediaTransform() : '');
            posViewer();
            if (viewerLocked) panLockedViewer();
        }

        // alternately flip image or video vertically and horizontally
        function flipImage() {
            if (!imgFullSize) return;
            flip = (flip + 1) % 4;
            updateMediaTransform();

            // flip timestamp on videos
            if (imgFullSize.is('video') && options.videoTimestamp) {
                $('#hzContainer').removeClass('flipX flipXY flipXYX').addClass(['', 'flipX', 'flipXY', 'flipXYX'][flip]);
                addTimestampTrack(imgFullSize[0]);
            }
        }

        // rotate image or video 90 degrees clockwise
        function rotateImage() {
            if (!imgFullSize) return;
            rotation = (rotation + 90) % 360;
            updateMediaTransform();
        }

        // close the displayed media, and store its url so it won't be zoomed again
        function banImage() {
            const url = (srcDetails.requestedUrl || srcDetails.audioUrl || srcDetails.url)?.replace(/\.audio$/, ''); // see 'isImageBanned'
            if (url) {
                bannedUrls[url] = {};
                chrome.runtime.sendMessage({action:'banImage', url:url, location:window.location.href});
            }
            closeViewerNow();
        }

        function saveImage() {
            cLog('checking for downloads permission');
            chrome.runtime.sendMessage({action:'getPermissionsContains', permissions: ['downloads']},
                function(hasPermission) {
                    if (hasPermission === true) {
                        saveImg();
                        saveVideo();
                        saveAudio();
                        savePlaylist();
                        saveSubtitles();
                    } else {
                        showToast('msgSavingDisabled', 5000);
                    }
                });
        }

        function copyLink() {
            const url = (srcDetails.audio && !srcDetails.video ? srcDetails.audioUrl : srcDetails.url);
            if (!url) return;
            copyText(url).then((copied) => showToast(copied ? 'msgLinkCopied' : 'msgCopyFailed'));
        }

        // Copy text to the clipboard. Return true if it was copied.
        async function copyText(text) {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch {
                // this API isn't available in pages served over http
                const textarea = $('<textarea/>').val(text).css({'position':'fixed', 'top':0, 'left':0, 'opacity':0}).appendTo(document.body);
                textarea[0].select();
                const copied = document.execCommand('copy');
                textarea.remove();
                return copied;
            }
        }

        function copyImage() {
            if (! srcDetails.url) return;
            const url = srcDetails.url.replaceAll(' ', '%20');
            const img = new Image();

            function onCopyFailed(e) {
                cLog(e);
                showToast('msgCopyFailed');
            }

            // Image is converted to png in order to be written to the clipboard
            img.onload = function() {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                canvas.getContext('2d').drawImage(img, 0, 0);
                try {
                    canvas.toBlob((blob) => {
                        if (!blob || !navigator.clipboard) {
                            onCopyFailed('image can\'t be copied');
                            return;
                        }
                        navigator.clipboard.write([new ClipboardItem({'image/png': blob})])
                            .then(() => showToast('msgImageCopied'))
                            .catch(onCopyFailed);
                    }, 'image/png');
                } catch (e) {
                    onCopyFailed(e);
                }
            };
            img.onerror = onCopyFailed;
            // Cross origin required to be set in order to convert canvas to blob
            img.crossOrigin = 'anonymous';
            img.src = url;
        }

        function saveImg() {
            if (!hz.hzViewer) return;
            let img = hz.hzViewer.find('img').get(0);
            if (!img) return;
            let src = img.src;
            let filename = getFilenameByMedia(fileMedias.IMG);
            if (!filename) return;

            if (options.addDownloadCaption) {
                // prefix with caption
                let caption = getCaption();
                if (caption) {
                    caption = '[' + caption + ']';
                    filename = `${caption} ${filename}`;
                }
            }
            if (options.addDownloadSize) {
                // prefix with size [WxH]
                let size = '[' + getSizeImage(img) + ']';
                filename = `${size} ${filename}`;
            }
            if (options.addDownloadIndex) {
                let gallery = hz.currentLink.data().hoverZoomGallerySrc;
                let index = hz.currentLink.data().hoverZoomGalleryIndex;
                if (gallery) {
                    index++;
                    let galleryLen = gallery.length.toString().length
                    let galleryIndex = `[${index.toString().padStart(galleryLen,'0')}-${gallery.length}]`;
                    filename = `${galleryIndex} ${filename}`;
                }
            }
            if (options.addDownloadOrigin) {
                // prefix with origin
                let origin = '[' + getOrigin() + ']';
                filename = `${origin} ${filename}`;
            }
            downloadResource(src, filename);
        }

        function saveVideo() {
            if (!hz.hzViewer) return;
            let video = hz.hzViewer.find('video').get(0);
            if (!video) return;
            let src = video.src;
            if (src.startsWith('blob:')) return;
            let filename = getFilenameByMedia(fileMedias.VIDEO);
            if (!filename) return;

            if (options.addDownloadCaption) {
                // prefix with caption
                let caption = getCaption();
                if (caption) {
                    caption = '[' + caption + ']';
                    filename = `${caption} ${filename}`;
                }
            }
            if (options.addDownloadSize) {
                // prefix with size [WxH]
                let size = '[' + getSizeVideo(video) + ']';
                filename = `${size} ${filename}`;
            }
            if (options.addDownloadDuration) {
                // prefix with duration [hh mm ss]
                let duration = hz.secondsToHms(video.duration);
                filename = (duration != '' ? '[' + duration + '] ' : '') + filename;
            }
            if (options.addDownloadOrigin) {
                // prefix with origin
                let origin = '[' + getOrigin() + ']';
                filename = `${origin} ${filename}`;
            }
            downloadResource(src, filename);
        }

        function saveAudio() {
            if (!hz.hzViewer) return;
            let audio = hz.hzViewer.find('audio').get(0);
            if (!audio) return;
            let src = audio.src;
            let filename = getFilenameByMedia(fileMedias.AUDIO);
            if (!filename) return;

            if (options.addDownloadCaption) {
                // prefix with caption
                let caption = getCaption();
                if (caption) {
                    caption = '[' + caption + ']';
                    filename = `${caption} ${filename}`;
                }
            }
            if (options.addDownloadDuration) {
                // prefix with duration [hh mm ss]
                let duration = hz.secondsToHms(audio.duration);
                filename = (duration != '' ? '[' + duration + '] ' : '') + filename;
            }
            if (options.addDownloadOrigin) {
                // prefix with origin
                let origin = '[' + getOrigin() + ']';
                filename = `${origin} ${filename}`;
            }
            downloadResource(src, filename);
        }

        function saveSubtitles() {
            if (!hz.hzViewer) return;
            let video = hz.hzViewer.find('video').get(0);
            let audio = hz.hzViewer.find('audio').get(0);
            if (!video && !audio) return;
            let filename = getFilenameByMedia(fileMedias.SUBTITLES);
            if (!filename) return;

            if (options.addDownloadCaption) {
                // prefix with caption
                let caption = getCaption();
                if (caption) {
                    caption = '[' + caption + ']';
                    filename = caption + filename;
                }
            }
            if (options.addDownloadOrigin) {
                // prefix with origin
                let origin = '[' + getOrigin() + ']';
                filename = origin + filename;
            }
            downloadResource(srcDetails.subtitlesUrl, filename);
        }

        // save the *** URL *** of playlist so user can load it in a video player such as VLC
        // the playlist itself is pretty useless
        function savePlaylist() {
            if (!hz.hzViewer) return;
            let video = hz.hzViewer.find('video').get(0);
            if (!video) return;
            let filename = getFilenameByMedia(fileMedias.PLAYLIST);
            if (!filename) return;

            if (options.addDownloadCaption) {
                // prefix with caption
                let caption = getCaption();
                if (caption) {
                    caption = '[' + caption + ']';
                    filename = caption + filename;
                }
            }
            if (options.addDownloadSize) {
                // prefix with size [WxH]
                let size = '[' + getSizeVideo(video) + ']';
                filename = size + filename;
            }
            if (options.addDownloadDuration) {
                // prefix with duration [hh mm ss]
                let duration = hz.secondsToHms(video.duration);
                filename = (duration != '' ? '[' + duration + ']' : '') + filename;
            }
            if (options.addDownloadOrigin) {
                // prefix with origin
                let origin = '[' + getOrigin() + ']';
                filename = origin + filename;
            }

            // download KO: This function must be called during a user gesture => debugger must be closed
            downloadResource(srcDetails.url, filename);
            savePlaylistAsMP3MP4(filename);
        }
        // save playlist to 2 distinct files:
        // - filename.m3u8.mp4 (video part)
        // - filename.m3u8.mp3 (audio part)
        function savePlaylistAsMP3MP4(filename) {
            // prefix with download folder if needed
            if (options.downloadFolder) {
                cLog('options.downloadFolder: ' + options.downloadFolder);
                let downloadFolder = options.downloadFolder;
                filename = downloadFolder + filename;
                cLog('filename: ' + filename);
            }

            // audio
            if (fmp4Data['audio'].length) {
                const blobAudio = new Blob([arrayConcat(fmp4Data['audio'])], {type:'application/octet-stream'});
                const blobAudioUrl = URL.createObjectURL(blobAudio);
                forceDownload(blobAudioUrl, filename + '.mp3');
                URL.revokeObjectURL(blobAudioUrl);
            }

            // video
            if (fmp4Data['video'].length) {
                const blobVideo = new Blob([arrayConcat(fmp4Data['video'])], {type:'application/octet-stream'});
                const blobVideoUrl = URL.createObjectURL(blobVideo);
                forceDownload(blobVideoUrl, filename + '.mp4');
                URL.revokeObjectURL(blobVideoUrl);
            }

            // audio & video
            if (fmp4Data['audiovideo'].length) {
                const blobAudioVideo = new Blob([arrayConcat(fmp4Data['audiovideo'])], {type:'application/octet-stream'});
                const blobAudioVideoUrl = URL.createObjectURL(blobAudioVideo);
                forceDownload(blobAudioVideoUrl, filename + '.mp4');
                URL.revokeObjectURL(blobAudioVideoUrl);
            }
        }

        function arrayConcat(inputArray) {
            var totalLength = inputArray.reduce( function(prev, cur) { return prev + cur.length} ,0);
            var result = new Uint8Array(totalLength);
            var offset = 0;
            inputArray.forEach(function(element) {
                result.set(element, offset);
                offset += element.length;
            });
            return result;
        }

        function getDurationFromVideo() {
            if (!hz.hzViewer) return;
            let video = hz.hzViewer.find('video').get(0);
            if (!video) return;
            return hz.secondsToHms(video.duration);
        }

        function getDurationFromAudio() {
            if (!hz.hzViewer) return;
            let audio = hz.hzViewer.find('audio').get(0);
            if (!audio) return;
            return hz.secondsToHms(audio.duration);
        }

        // return hostname with forbidden characters replaced by '_'
        function getOrigin() {
            return window.location.hostname.replace(regexForbiddenChars, '_');
        }

        // return displayed size (W x H)
        function getSizeVideo(video) {
            return video.videoWidth + 'x' + video.videoHeight;
        }

        // return displayed size (W x H)
        function getSizeImage(img) {
            return img.naturalWidth + 'x' + img.naturalHeight;
        }

        // return caption with forbidden characters replaced by '_'
        function getCaption() {
            let caption = hz.currentLink.data().hoverZoomCaption || hz.currentLink.data().hoverZoomGalleryCaption || '';
            return ('' + caption).replace(regexForbiddenChars, '_');
        }

        function rotateGalleryImg(rot) {
            cLog('rotateGalleryImg(' + rot + ')');
            var link = hz.currentLink, data = link ? link.data() : null;
            if (!data || !data.hoverZoomGallerySrc || data.hoverZoomGallerySrc.length === 1) {
                return; // no gallery to rotate or gallery with only one image
            }

            var len = data.hoverZoomGallerySrc.length;
            // banned items are skipped, as when they are hovered: the first source that isn't banned is displayed
            const firstAllowedSrc = i => [].concat(data.hoverZoomGallerySrc[i]).findIndex(src => src && !isImageBanned(hoverZoom.getFullUrl(src)));
            let index = data.hoverZoomGalleryIndex, srcIndex = -1;
            for (let tries = 1; tries < len && srcIndex === -1; tries++) {
                if ((index + rot < 0 || index + rot >= len) && !options.galleriesLoopEnabled) {
                    // The user attempted to naviagte past the start/end of an album, but looping is disabled, so we do
                    // nothing.
                    return;
                }
                index = (index + rot + len) % len;
                srcIndex = firstAllowedSrc(index);
            }
            if (srcIndex === -1) return; // all the other items are banned
            data.hoverZoomGalleryIndex = index;
            updateImageFromGallery(link);

            data.hoverZoomSrcIndex = options.enableGalleries ? srcIndex : 0;
            loading = true;
            hzGallery?.text('.../' + data.hoverZoomGallerySrc.length);

            loadNextGalleryImage();
            preloadGalleryImage((data.hoverZoomGalleryIndex + rot + len) % len);
        }

        function loadNextGalleryImage() {
            clearTimeout(loadFullSizeImageTimeout);
            if (!hz.currentLink || !imgFullSize) return;
            // keep same viewer when switching from image to image
            // recreate viewer when switching to video, audio or playlist
            let isImgLinkPrev = isImageLink(srcDetails.url);
            // full address, as when the link is hovered: a banned item is recognized whatever the address given by the plug-in
            srcDetails.url = hoverZoom.getFullUrl(hz.currentLink.data().hoverZoomSrc[hz.currentLink.data().hoverZoomSrcIndex]);
            srcDetails.audioUrl = undefined;
            srcDetails.requestedUrl = srcDetails.url;
            let isImgLinkNext = isImageLink(srcDetails.url);
            if (isImgLinkPrev && isImgLinkNext) {
                imgFullSize.off('load', nextGalleryImageOnLoad).off('error', srcFullSizeOnError);
                imgFullSize.on('load', nextGalleryImageOnLoad).on('error', srcFullSizeOnError).attr('src', srcDetails.url);
            } else {
                const wasLocked = viewerLocked;
                removeMedias();
                if (wasLocked) {
                    viewerLocked = true;
                }
                loadFullSizeImage();
            }
            getAdditionalInfosFromServer(srcDetails.url);
        }

        function nextGalleryImageOnLoad() {
            cLog('nextGalleryImageOnLoad');
            if (loading) {
                loading = false;
                posViewer();

                var data = hz.currentLink ? hz.currentLink.data() : null;
                if (data && data.hoverZoomGallerySrc && data.hoverZoomGallerySrc.length > 0) {
                    hzGallery?.text((data.hoverZoomGalleryIndex + 1) + '/' + data.hoverZoomGallerySrc.length);
                }

                if (!options.ambilightEnabled) {
                    displayCaptionMiscellaneousDetails();
                }

                posViewer();
                if (viewerLocked && imgFullSize) {
                    panLockedViewer();
                }
            }
        }

        function updateImageFromGallery(link) {
            if (options.enableGalleries) {
                var data = link.data();
                data.hoverZoomSrc = data.hoverZoomGallerySrc[data.hoverZoomGalleryIndex];

                if (data.hoverZoomGalleryCaption) {
                    data.hoverZoomCaption = data.hoverZoomGalleryCaption[data.hoverZoomGalleryIndex];
                } else {
                    prepareImgCaption(link);
                }
            }
        }

        function preloadGalleryImage(index) {
            // the source that will be displayed: banned ones are skipped (see 'rotateGalleryImg')
            const src = [].concat(hz.currentLink.data().hoverZoomGallerySrc[index]).find(src => src && !isImageBanned(hoverZoom.getFullUrl(src)));
            if (src) new Image().src = src;
        }

        function init() {
            if (!window.innerHeight || !window.innerWidth || !options.extensionEnabled || isExcludedSite()) {
                return;
            }

            frameBackgroundColor(options.frameBackgroundColor);
            frameThickness(options.frameThickness);
            fontSize(options.fontSize);
            captionDetailShadow(options.captionDetailShadowEnabled);
            maxWidth(options.maxWidth);
            maxHeight(options.maxHeight);

            body100pct = (body.css('position') != 'static') || (body.css('padding-left') == '0px' && body.css('padding-right') == '0px' && body.css('margin-left') == '0px' && body.css('margin-right') == '0px' && (body.css('max-width') == 'none' || body.css('max-width') == '100%'));
            hz.pageGenerator = $('meta[name="generator"]').attr('content');
            prepareImgLinks();
            bindEvents();

            debug = options.debug;
        }

        chrome.runtime.onMessage.addListener(onMessage);
        loadOptions();
        loadBannedImages();

        // Some websites replace the whole page body when navigating
        new MutationObserver(function() {
            forgetRemovedViewer();
            if (document.body && document.body !== body[0]) {
                body = $(document.body);
                if (eventsBound) {
                    unbindObserver();
                    bindObserver();
                    prepareImgLinksAsync();
                }
            }
        }).observe(document.documentElement, {childList: true});
    },

    // __________________________________________________________________
    // Public functions

    // Search for links or images using the 'filter' parameter,
    // process their src or href attribute using the 'search' and 'replace' values,
    // store the result in the link and add the link to the 'res' array.
    urlReplace:function (res, filter, search, replace, parentFilter) {
        $(filter).each(function () {
            var _this = $(this), link, url, thumbUrl;
            if (parentFilter) {
                if (Array.isArray(parentFilter)) {
                    // try each filter until parent is found
                    // if filter == '' then parent = this
                    $.each(parentFilter, function(k, v) {
                        if (v == '') {
                            link = _this;
                            return false;
                        }
                        link = _this.parents(v);
                        if (link[0]) {
                            return false;
                        }
                    });
                } else {
                    link = _this.parents(parentFilter);
                }
            } else {
                link = _this;
            }
            if (!link[0]) {
                return;
            }
            url = hoverZoom.getThumbUrl(this);
            if (!url) {
                return;
            }
            thumbUrl = url;
            if (Array.isArray(search)) {
                for (var i = 0; i < search.length; i++) {
                    url = url.replace(search[i], replace[i]);
                }
            } else {
                url = url.replace(search, replace);
            }

            if (thumbUrl == url) {
                return;
            }
            url = unescape(url);
            var data = link.data().hoverZoomSrc;
            if (Object.prototype.toString.call(data) === '[object Array]') {
                // avoid duplicates
                if (data.indexOf(url) === -1) {
                    data.unshift(url); // 1st position
                }
            } else {
                data = [url];
            }
            link.data().hoverZoomSrc = data;
            res.push(link);
        });
    },

    // Extract a thumbnail url from an element, whether it be a link,
    // an image or a element with a background image.
    // If image and backgroundImage are both present: choose image
    getThumbUrl:function (el) {
        const src = hoverZoom.isEmbeddedImg(el.src) ? '' : el.src; // discard embedded images
        if (src) return src;

        const dataSrc = el.getAttribute('data-src');
        if (dataSrc) return dataSrc;

        // computing styles is slow, so it is done only if needed
        const backgroundImage = getComputedStyle(el).backgroundImage;
        if (backgroundImage.indexOf('url') !== -1 && !hoverZoom.isEmbeddedImg(backgroundImage)) {
            const backgroundImageSrc = backgroundImage.replace(/.*url\s*\(\s*(.*)\s*\).*/i, '$1').replace(/"/g,'');
            if (backgroundImageSrc) return backgroundImageSrc;
        }

        return el.href;
    },

    // Embedded image url look like:  "data:image/png;base64,Base64 encoded string of the image"
    // sample: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUAAAAFCAYAAACNbyblAAAAHElEQVQI12P4//8/w38GIAXDIBKE0DHxgljNBAAO9TXL0Y4OHwAAAABJRU5ErkJggg=="
    isEmbeddedImg:function (url) {
        if (!url) return false;
        return !(url.indexOf('data:image') === -1 && url.indexOf('base64') === -1);

    },

    // Simulates a mousemove event to force a zoom call
    displayPicFromElement:function (el, force) {
        if (el.filter(':hover').length > 0 || force) {
            hoverZoom.currentLink = el;
            $(document).mousemove();
        }
    },

    // Create and displays the zoomed image or video viewer
    createHzViewer:function (displayNow) {
        if (!hoverZoom.hzViewer) {
            hoverZoom.hzViewer = $('<div id="hzViewer"></div>').appendTo(document.body);

            // If the user clicks the image, this simulates a click underneath
            hoverZoom.hzViewer.click(function (event) {
                // Locked video clicks control playback, don't forward them to the page.
                if (event.target.tagName === 'VIDEO') { return; }
                if (hoverZoom.currentLink && hoverZoom.currentLink.length) {
                    var simEvent = document.createEvent('MouseEvents');
                    simEvent.initMouseEvent('click', event.bubbles, event.cancelable, event.view, event.detail,
                        event.screenX, event.screenY, event.clientX, event.clientY,
                        event.ctrlKey, event.altKey, event.shiftKey, event.metaKey, event.button, null);
                    hoverZoom.currentLink[0].dispatchEvent(simEvent);
                }
            });

        }
        hoverZoom.hzViewer.css(hoverZoom.hzViewerCss);
        hoverZoom.hzViewer.empty();
        hoverZoom.hzViewer.css('visibility', 'hidden');
        if (displayNow) {
            hoverZoom.hzViewer.stop(true, true).fadeTo(options.fadeDuration, options.picturesOpacity);
        }
    },

    // handle the loading image spinner
    // its color depends on loading staus:
    // - green: loading started
    // - orange: img skipped (reason depends on Options settings: image already big enough, etc)
    // - red: an error occured (displayed in console)
    displayImgLoader:function (status, position) {

        // orange & red spinners are optional
        if (options.displayImageLoader === false && (status === 'skipped' || status === 'error')) return;

        // check that loader exists
        if (hoverZoom.hzLoader == null) {
            hoverZoom.hzLoader = $('<div id="hzLoader"><img src="' + chrome.runtime.getURL('images/loading.gif') + '" style="opacity: 0.8; padding: 0; margin: 0" /></div>');
            hoverZoom.hzLoader.width('auto').height('auto');
            hoverZoom.hzLoader.css(hoverZoom.hzLoaderCss);
            if (position) hoverZoom.hzLoader.css({top:position.top, left:position.left});
            hoverZoom.hzLoader.appendTo(document.body);
        } else {
            // adjust position
            if (position === undefined) {
                position = hoverZoom.hzLoader.position(); // reuse position of loader
            }
            hoverZoom.hzLoader.css({top:position.top, left:position.left});
        }

        // check loading status
        if (status === 'loading') {
            hoverZoom.hzLoader[0].classList = 'imgLoading';
            hoverZoom.hzLoader.css(hoverZoom.hzViewerLoadingCss);
        }
        if (status === 'skipped') {
            hoverZoom.hzLoader[0].classList = 'imgSkipped';
            hoverZoom.hzLoader.css(hoverZoom.hzViewerSkippedCss);
        }
        if (status === 'error') {
            hoverZoom.hzLoader[0].classList = 'imgError';
            hoverZoom.hzLoader.css(hoverZoom.hzViewerErrorCss);
        }

        if ($('#hzLoader').length === 0) hoverZoom.hzLoader.appendTo(document.body);
        if (position) hoverZoom.hzLoader.css({top:position.top, left:position.left});
    },

    // Preloads zoomed images, but not banned ones
    preloadImages:function (isImageBanned) {
        const links = $('.hoverZoomLink'),
            preloadDelay = 200;
        let preloadIndex = 0;

        // links are preloaded one by one: a new call replaces the previous one
        clearTimeout(hoverZoom.preloadTimeout);
        const preloadId = hoverZoom.preloadId = (hoverZoom.preloadId || 0) + 1;

        function preloadNextImage() {
            if (preloadId !== hoverZoom.preloadId) return;

            while (preloadIndex < links.length) {
                const link = links.eq(preloadIndex++),
                    data = link.data(),
                    // the list of sources that was preloaded is kept: elements reused for other images are preloaded again,
                    // but not the same sources given again by the page, after one of them failed
                    sources = data.hoverZoomSrc?.join('\n'),
                    src = data.hoverZoomPreloaded === sources ? '' : data.hoverZoomSrc?.[data.hoverZoomSrcIndex || 0];
                if (!src) continue; // already preloaded, or source isn't known yet
                if (isImageBanned && isImageBanned(hoverZoom.getFullUrl(src))) continue; // not displayed either when it is hovered

                // a new call ignores the images requested by the previous one
                // the page may give the element other sources meanwhile: they will be preloaded by a later call
                const isCurrent = () => data.hoverZoomSrc?.join('\n') === sources;
                $('<img>').on('load', function () {
                    if (preloadId !== hoverZoom.preloadId) return;
                    if (isCurrent()) data.hoverZoomPreloaded = sources;
                    preloadNextImageAsync();
                }).on('error', function () {
                    if (preloadId !== hoverZoom.preloadId) return;
                    if (isCurrent()) {
                        if ((data.hoverZoomSrcIndex || 0) < data.hoverZoomSrc.length - 1) {
                            data.hoverZoomSrcIndex = (data.hoverZoomSrcIndex || 0) + 1;
                            preloadIndex--;
                        } else {
                            // all attempts to pre-load img have failed and there are no more src to try,
                            // so tag img as preloaded and move to next img
                            data.hoverZoomPreloaded = sources;
                        }
                    }
                    preloadNextImageAsync();
                }).attr('src', src);
                return;
            }
        }

        function preloadNextImageAsync() {
            if (preloadId !== hoverZoom.preloadId) return;
            hoverZoom.preloadTimeout = setTimeout(preloadNextImage, preloadDelay);
        }

        hoverZoom.preloadTimeout = setTimeout(preloadNextImage, preloadDelay);
    },

    prepareOEmbedLink:function (link, apiEndpoint, linkUrl) {
        if (!linkUrl) {
            linkUrl = hoverZoom.getThumbUrl(link);
        }
        link = $(link);
        $.getJSON(apiEndpoint + linkUrl, function (data) {
            if (data && data.type === 'photo' && data.url) {
                link.data().hoverZoomSrc = [data.url];
                link.addClass('hoverZoomLink');
                hoverZoom.displayPicFromElement(link);
            }
        });
    },

    prepareLink:function (link, src) {
        if (Array.isArray(src)) {
            link.data().hoverZoomGallerySrc = src;
            link.data().hoverZoomGalleryIndex = 0;
            link.data().hoverZoomSrc = src[0];
            if (Array.isArray(link.data().hoverZoomGalleryCaption)) {
                link.data().hoverZoomCaption = link.data().hoverZoomGalleryCaption[0];
            }
        } else {
            link.data().hoverZoomSrc = [src];
        }
        if (!link.data().hoverZoomCaption && link.attr('alt')) {
            link.data().hoverZoomCaption = link.attr('alt');
        }
        link.addClass('hoverZoomLink');
        link.addClass('hoverZoomLinkFromPlugIn');
        hoverZoom.displayPicFromElement(link);
    },

    prepareFromDocument:function (link, url, getSrc, isAsync = false) {
        url = url.replace('http:', location.protocol);
        chrome.runtime.sendMessage({action:'ajaxRequest', url: url, method: 'GET'}, function(data) {
            let doc = document.implementation.createHTMLDocument();
            doc.body.innerHTML = data;
            const httpRefresh = doc.querySelector('meta[http-equiv="refresh"][content]');
            if (httpRefresh) {
                let redirUrl = httpRefresh.content.substr(httpRefresh.content.toLowerCase().indexOf('url=') + 4);
                if (redirUrl) {
                    redirUrl = redirUrl.replace('http:', location.protocol);
                    hoverZoom.prepareFromDocument(link, redirUrl, getSrc, isAsync);
                }
            }

            const handleSrc = function (src) {
                if (src)
                    hoverZoom.prepareLink(link, src);
            };

            if (isAsync) {
                getSrc(doc, handleSrc);
            } else {
                let src = getSrc(doc);
                handleSrc(src);
            }
        });
    },

    getFullUrl:function (url) {
        url = url.trim();
        if (/^(https?|file|blob|data):/i.test(url)) return url;
        try {
            return new URL(url, document.baseURI).href;
        } catch {
            return url;
        }
    },

    // https://dev.to/alexparra/js-seconds-to-hh-mm-ss-22o6
    // * Convert seconds to HH MM SS
    // * If seconds exceeds 24 hours, hours will be greater than 24 (30 05 10)
    // *
    // * @param {number} seconds
    // * @returns {string}
    secondsToHms:function (seconds) {
        if (!isFinite(seconds)) return ''; // unknown duration or live stream
        const SECONDS_PER_DAY = 86400;
        const HOURS_PER_DAY = 24;
        const days = Math.floor(seconds / SECONDS_PER_DAY);
        const remainderSeconds = seconds % SECONDS_PER_DAY;
        const hms = new Date(remainderSeconds * 1000).toISOString().substring(11, 19);
        return hms.replace(/^(\d+)/, h => `${Number(h) + days * HOURS_PER_DAY}`.padStart(2, '0')).replace(/:/g, ' ');
    },

    // https://css-tricks.com/converting-color-spaces-in-javascript/
    hexToHSL:function (H) {
        // Convert hex to RGB first
        let r = 0, g = 0, b = 0;
        if (H.length == 4) {
            r = "0x" + H[1] + H[1];
            g = "0x" + H[2] + H[2];
            b = "0x" + H[3] + H[3];
        } else if (H.length == 7) {
            r = "0x" + H[1] + H[2];
            g = "0x" + H[3] + H[4];
            b = "0x" + H[5] + H[6];
        }
        // Then to HSL
        r /= 255;
        g /= 255;
        b /= 255;
        let cmin = Math.min(r,g,b),
            cmax = Math.max(r,g,b),
            delta = cmax - cmin,
            h = 0,
            s = 0,
            l = 0;

        if (delta == 0)
            h = 0;
        else if (cmax == r)
            h = ((g - b) / delta) % 6;
        else if (cmax == g)
            h = (b - r) / delta + 2;
        else
            h = (r - g) / delta + 4;

        h = Math.round(h * 60);

        if (h < 0)
            h += 360;

        l = (cmax + cmin) / 2;
        s = delta == 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
        s = +(s * 100).toFixed(1);
        l = +(l * 100).toFixed(1);

        let hsl = {};
        hsl.h = h;
        hsl.s = s;
        hsl.l = l;
        return hsl;
    },

    // Reduce a fraction by finding the Greatest Common Divisor and dividing by it.
    reduceFraction:function (numerator, denominator) {
        var gcd = function gcd (a, b) {
            return b ? gcd(b, a%b) : a;
            };
        gcd = gcd(numerator,denominator);
        return [numerator/gcd, denominator/gcd];
    },

    getUrlScheme:function (url) {
        let scheme = '';
        try {
            let urlTmp = new URL(url);
            scheme = urlTmp.protocol;
        } catch {}
        return scheme;
    },

    cLog:function (msg) {

        cLog(msg);
    },

    cTime:function (msg) {

        cTime(msg);
    },

    cTimeEnd:function (msg) {

        cTimeEnd(msg);
    },

    // Find key(s) in JSON object and return corresponding value(s) and path(s)
    // If key not found then return []
    // Search is NOT case-sensitive
    // https://gist.github.com/killants/569c4af5f2983e340512916e15a48ac0
    getKeysInJsonObject:function (jsonObj, searchKey, isRegex, maxDeepLevel, currDeepLevel) {

        var bShowInfo = false;

        maxDeepLevel = ( maxDeepLevel || maxDeepLevel == 0 ) ? maxDeepLevel : 100;
        currDeepLevel = currDeepLevel ? currDeepLevel : 1 ;
        isRegex = isRegex ? isRegex : false;

        // check RegEx validity if needed
        var re;
        if (isRegex) {
            try {
                re = new RegExp(searchKey);
            } catch (e) {
                cLog(e);
                return [];
            }
        }

        if ( currDeepLevel > maxDeepLevel ) {
            return [];
        } else {

            var keys = [];

            for ( var curr in jsonObj ) {
                var currElem = jsonObj[curr];

                if ( currDeepLevel == 1 && bShowInfo ) { cLog("getKeysInJsonObject : Looking property \"" + curr + "\" ") }

                if ( isRegex ? re.test(curr) : curr.toLowerCase() === searchKey.toLowerCase() ){
                    var r = {};
                    r.key = curr;
                    r.value = currElem;
                    r.path = '["' + curr + '"]';
                    r.depth = currDeepLevel;
                    keys.push( r );
                }

                if ( typeof currElem == "object" ) { // object is "object" and "array" is also in the eyes of "typeof"
                    // search again :D
                    var deepKeys = hoverZoom.getKeysInJsonObject( currElem, searchKey, isRegex, maxDeepLevel, currDeepLevel + 1 );

                    for ( var e = 0; e < deepKeys.length; e++ ) {
                        // update path backwards
                        deepKeys[e].path = '["' + curr + '"]' + deepKeys[e].path;
                        keys.push( deepKeys[e] );
                    }
                }
            }
            return keys;
        }
    },

    // Find value(s) in JSON object and return corresponding key(s) and path(s)
    // If value not found then return []
    // Search is NOT case-sensitive
    // ref: https://gist.github.com/killants/569c4af5f2983e340512916e15a48ac0
    getValuesInJsonObject:function (jsonObj, searchValue, isRegex, isPartialMatch, isFirstMatchOnly, maxDeepLevel, currDeepLevel) {

        var bShowInfo = false;

        maxDeepLevel = ( maxDeepLevel || maxDeepLevel == 0 ) ? maxDeepLevel : 100;
        currDeepLevel = currDeepLevel ? currDeepLevel : 1 ;
        isRegex = isRegex ? isRegex : false;

        // check RegEx validity if needed
        var re;
        if ( isRegex ) {
            try {
                re = new RegExp(searchValue);
            } catch (e) {
                cLog(e);
                return [];
            }
        } else {
            searchValue = searchValue.toString().toLowerCase();
        }

        if ( currDeepLevel > maxDeepLevel ) {
            return [];
        } else {

            var keys = [];

            for ( var curr in jsonObj ) {
                var currElem = jsonObj[curr];

                if ( currDeepLevel == 1 && bShowInfo ) { cLog("getValuesInJsonObject : Looking property \"" + curr + "\" ") }

                if ( typeof currElem == "undefined" ) continue;

                if ( typeof currElem == "object" ) { // object is "object" and "array" is also in the eyes of "typeof"
                    // search again :D
                    var deepKeys = hoverZoom.getValuesInJsonObject( currElem, searchValue, isRegex, isPartialMatch, isFirstMatchOnly, maxDeepLevel, currDeepLevel + 1 );
                    for ( var e = 0; e < deepKeys.length; e++ ) {
                        // update path backwards
                        deepKeys[e].path = '["' + curr + '"]' + deepKeys[e].path;
                        keys.push( deepKeys[e] );
                    }
                } else {

                    if ( isRegex ? re.test(currElem) : ( isPartialMatch ? currElem.toString().toLowerCase().indexOf(searchValue) !== -1 : currElem.toString().toLowerCase() === searchValue ) ){

                        var r = {};
                        r.key = curr;
                        r.value = currElem;
                        r.path = '["' + curr + '"]';
                        r.depth = currDeepLevel;
                        keys.push( r );
                        if (isFirstMatchOnly) return keys;
                    }
                }
            }
            return keys;
        }
    },

    // Return JSON object corresponding to path, without using the Evil eval
    // path syntax: [key 1][key 2][key 3]...[key n-2][key n-1][key n]
    // if level = 0 or undefined: use full path ([key 1]...[key n]) to return child
    // if level = 1: shorten path ([key 1]...[key n-1]) to return parent
    // if level = 2: shorten path ([key 1]...[key n-2]) to return grand-parent
    // ...
    getJsonObjectFromPath:function (jsonObj, path, level) {
        if (!path || path.length < 4) return jsonObj;
        var keys = path.substr(2, path.length - 4).split('"]["');
        let result = jsonObj;
        if (level) {
            keys = keys.slice(0, Math.max(keys.length - level, 1));
        }
        keys.forEach(key => result = result[key]);
        return result;
    },

    // Replace unicode by decoded chars
    // e.g: https:u002Fu002Fwww.deviantart.comu002Fjoensou002Fartu002FLate-to-the-party-984921567
    //   => https://www.deviantart.com/joenso/art/Late-to-the-party-984921567
    decodeUnicode:function(strUnicode) {
        const re = /u00([0-9A-F]{2})/gi;
        return strUnicode.replace(re, function (match, grp) { return String.fromCharCode(parseInt(grp, 16)); });
    },

    // Find matching bracket : {...}, (...), [...], ...
    //                             ^      ^      ^
    // credits: https://github.com/alfnielsen/find-matching-bracket
    // return:
    // => position (0-based) of matching bracket if found
    // => -1 if cursor comes to end of code without finding maching bracket
    // => -2 if startPostion don't match start bracket
    // => -3 if end bracket dont match start bracket
    //
    // ex1 : '{"comments":7,"favourites":72,"views":38946,"downloads":1,"privatelyCollected":0}'
    // => matchBracket(ex1, 0) returns 80
    // ex2 : '{"comments":7,"favourites":72,"views":38946,"downloads":1,"privatelyCollected":0]'
    // => matchBracket(ex2, 0) returns -1
    // ex3 : '{"t":"92S","r":0,"c":"/v1/crop/w_92,h_92,x_11,y_0,scl_0.13469985358712,q_70,strp/<prettyName>-92s.jpg","h":92,"w":92,"ss":[{"x":2,"c":"/v1/crop/w_184,h_184,x_23,y_0,scl_0.26939970717423,q_70,strp/<prettyName>-92s-2x.jpg","w":184,"h":184}]}'
    // => matchBracket(ex3, 123) returns 236
    // => matchBracket(ex3, 124) returns 237
    matchBracket:function(data, startPosition) {
        return matchBracket(data, startPosition);
    },

    // Given data position, find closest matching brackets : {.....{........................................}.....}
    //                                                             ^                   ^                    ^
    //                                                             |                   |                    |
    //                                                             |               data position            |
    //                                                         open bracket                             close bracket
    //
    // return:
    // => positions (0-based) of matching brackets if found e.g: { 100, 155 }
    // => { -1, -1 } if no matching brackets found
    matchBrackets:function(data, dataPosition, validOpenBrackets) {
        let openPosition = dataPosition; // start searching at closest position
        let result = {};
        // move left step-by-step from dataPosition until an enclosing match is found
        while (openPosition >= 0) {
            let closePosition = matchBracket(data, openPosition);
            if (closePosition < 0) {
                openPosition = openPosition - 1; // move left
            } else if (closePosition < dataPosition) {
                // matching brackets found but they do not enclose target data position so go on searching
                openPosition = openPosition - 1; // move left
            } else {
                // check that brackets are valid, usually we are looking for { or [
                let openBracket = data[openPosition];
                if (validOpenBrackets.indexOf(openBracket) == -1) {
                    openPosition = openPosition - 1; // move left
                } else {
                    result.openPos = openPosition;
                    result.closePos = closePosition;
                    return result;
                }
            }
        }
        result.openPos = result.closePos = -1;
        return result;
    },

    // Return largest src available in srcset according to width and density
    // samples srcsets:
    // "http://static.picto.fr/wp-content/uploads/2017/05/Grand-Trouble.jpg"
    // "http://static.picto.fr/wp-content/uploads/2017/05/Grand-Trouble.jpg 489w, http://static.picto.fr/wp-content/uploads/2017/05/Grand-Trouble-768x1099.jpg 768w"
    // "http://static.picto.fr/wp-content/uploads/2017/05/Grand-Trouble.jpg 1x, http://static.picto.fr/wp-content/uploads/2017/05/Grand-Trouble-768x1099.jpg 2x"
    // "resize1-lejdd.ladmedia.fr/rcrop/620,310/img/var/europe1/storage/images/lejdd/jdd-paris/paris-le-nouveau-palais-de-justice-ou-lon-ne-peut-pas-se-garer-3627203/47706995-1-fre-FR/Paris-Le-nouveau-palais-de-justice-ou-l-on-ne-peut-pas-se-garer.jpg 620w,
    // resize1-lejdd.ladmedia.fr/rcrop/300,150/img/var/europe1/storage/images/lejdd/jdd-paris/paris-le-nouveau-palais-de-justice-ou-lon-ne-peut-pas-se-garer-3627203/47706995-1-fre-FR/Paris-Le-nouveau-palais-de-justice-ou-l-on-ne-peut-pas-se-garer.jpg 300w,
    // resize1-lejdd.ladmedia.fr/rcrop/710,355/img/var/europe1/storage/images/lejdd/jdd-paris/paris-le-nouveau-palais-de-justice-ou-lon-ne-peut-pas-se-garer-3627203/47706995-1-fre-FR/Paris-Le-nouveau-palais-de-justice-ou-l-on-ne-peut-pas-se-garer.jpg 710w,
    // resize1-lejdd.ladmedia.fr/rcrop/940,470/img/var/europe1/storage/images/lejdd/jdd-paris/paris-le-nouveau-palais-de-justice-ou-lon-ne-peut-pas-se-garer-3627203/47706995-1-fre-FR/Paris-Le-nouveau-palais-de-justice-ou-l-on-ne-peut-pas-se-garer.jpg 940w"
    // "https://video-images.vice.com/_uncategorized/1522934375314-retinite1.png?resize=400:*, https://video-images.vice.com/_uncategorized/1522934375314-retinite1.png?resize=600:* 2x"
    // "https://www.parismatch.com/lmnr/f/webp/r/72,48,forcex,center-middle/img/var/pm/public/media/image/2024/03/31/12/2024-03-31t094641z_493903911_rc2xw6a0kxis_rtrmadp_3_britain-royals.jpg?VersionId=V90sjBHDp8nZOHJEoSwrJK3SThPIaGtD,
    // https://www.parismatch.com/lmnr/f/webp/r/144,96,forcex,center-middle/img/var/pm/public/media/image/2024/03/31/12/2024-03-31t094641z_493903911_rc2xw6a0kxis_rtrmadp_3_britain-royals.jpg?VersionId=V90sjBHDp8nZOHJEoSwrJK3SThPIaGtD 2x"
    getBiggestSrcFromSrcset:function(srcset) {

        if (srcset == undefined)
            return undefined;

        // discard inline images
        if (hoverZoom.isEmbeddedImg(srcset))
            return undefined;

        var src = undefined;
        srcset = srcset.trim();

        srcset = srcset.replace(/,http/g, ', http');
        if (srcset.indexOf(", ") != -1) {

            if (srcset.indexOf("x, ") != -1) { srcset = srcset.split("x, "); }
            else if (srcset.indexOf("w, ") != -1) { srcset = srcset.split("w, "); }
            else { srcset = srcset.split(", "); }

            var urls = new Map();
            var xws = [];
            // separate urls and density/width
            for (var i = 0; i < srcset.length; i++) {
                var el = srcset[i].trim();
                var url, xw;
                if (el.indexOf(' ') == -1) {
                    url =  el;
                    xw  = "1x"; // default value
                }
                else {
                    url = el.split(' ')[0];
                    xw = el.split(' ')[1];
                }
                xw = xw.replace('x','').replace('w','');
                urls.set(parseInt(xw), url);
                xws.push(parseInt(xw));
            }
            // sort density/width
            xws.sort(function(a, b){return b-a});
            // select url associated to largest density/width
            src = urls.get(xws[0]);
        }
        else {
            srcset = srcset.trim();
            if (srcset.indexOf(' ') == -1) { src = srcset; }
            else {
                src = srcset.split(' ')[0].trim();
            }
        }
        return src;
    },

    emptyHoverZoomViewer:function(now) {
        if (!hoverZoom.hzViewer) return;
        hoverZoom.hzViewer.stop(true, true).fadeOut(now ? 0 : options.fadeDuration, function () {
            hoverZoom.hzViewer.empty();
        });
    },

    // Parse cookie and return value associated to cname: cname=value
    // Return "" if not found
    getCookie:function(cname) {
        const name = `${cname.toLowerCase()}=`;
        const decodedCookie = decodeURIComponent(document.cookie);
        const cookies = decodedCookie.split(';');
        for (const cookie of cookies) {
            const trimmedCookie = cookie.trim();
            if (trimmedCookie.toLowerCase().startsWith(name)) {
                return trimmedCookie.substring(name.length);
            }
        }
        return "";
    }
};

hoverZoom.loadHoverZoom();
