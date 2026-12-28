var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Facebook',
    version:'4.2',

    prepareImgLinks:function (callback) {
        const pluginName = this.name;
        const res = [];

        // persisted query IDs
        const photoQuery = '7004935099536142'; // CometPhotoRootContentQuery
        const videoQuery = '6362686907141837'; // CometTahoeRootQuery
        const profileQuery = '5087453091272318'; // ProfileCometHeaderQuery
        const marketplaceQuery = '3423773414366589'; // MarketplacePDPContainerQuery
        const storiesQuery = '2586853698032602'; // StoriesSuspenseContentPaneRootWithEntryPointQuery
        const albumQuery = '34407011978913359'; // ProfileCometLegacyAlbumGridViewPaginationQuery
        const albumBatchSize = 14; // maximum number of photos returned by albumQuery

        // Runs a persisted query, returns the first non-empty value found in response for given keys
        async function query(docId, variables, ...keys) {
            // samples:
            // ["DTSGInitialData",[],{"token":"<token>"},258]
            // ["DTSGInitData",[],{"token":"<token>","async_get_token":"..."},3515]
            const html = document.documentElement.innerHTML;
            const token = html.match(/\["DTSGInit(?:ial)?Data",\[\],\{"token":"([^"]+)"/) || html.match(/\{"token":"([^"]+)"/);
            if (!token) return;

            try {
                const response = await $.ajax({
                    type: 'POST',
                    dataType: 'text',
                    url: 'https://www.facebook.com/api/graphql',
                    // without __a and __comet_req, photo urls differ from those of the page, so album covers can't be matched
                    data: {__a: 1, __comet_req: 15, fb_dtsg: token[1], variables: JSON.stringify({scale: 8, ...variables}), doc_id: docId}
                });
                // response can be made of several JSON objects, one per line
                const lines = response.split('\n');
                for (const key of keys) {
                    for (const line of lines.filter(l => l.includes('"' + key + '"'))) {
                        const found = hoverZoom.getKeysInJsonObject(JSON.parse(line), key).find(k => k.value);
                        if (found) return found.value;
                    }
                }
            } catch (e) { cLog(e) }
        }

        // Searches document's scripts for the user whose profile url ends with username
        function findUserId(username) {
            const profileUrl = 'facebook.com/' + username.toLowerCase();
            for (const text of $('script').get().map(s => s.text).filter(t => t.includes(username))) {
                try {
                    const json = JSON.parse(text);
                    for (const match of hoverZoom.getValuesInJsonObject(json, profileUrl, false, true)) {
                        const user = hoverZoom.getJsonObjectFromPath(json, match.path, 1);
                        if (match.key == 'url' && user.id && match.value.toLowerCase().replace(/\/$/, '').endsWith(profileUrl)) return user.id;
                    }
                } catch {}
            }
        }

        // Variables other than IDs are required: without them queries work but fail from time to time
        async function loadPhoto(id) {
            const variables = {nodeID: id, isMediaset: true, privacySelectorRenderLocation: 'COMET_MEDIA_VIEWER', renderLocation: 'permalink'};
            const media = await query(photoQuery, variables, 'currMedia');
            return [media?.image?.uri];
        }

        // Albums and posts only list the still image of a video
        async function getMediaSrc(media) {
            return (media.__typename == 'Video' && (await loadVideo(media.id))[0]) || media.image.uri;
        }

        // Loads all images and videos of a post, starting with the linked one
        async function loadPost(id, data) {
            const mediaset = id.match(/pcb\.\d+/)[0], mediaId = id.replace(mediaset, '').match(/\d+/)[0];
            const items = [];
            let media, cursor = null;
            do {
                media = await query(albumQuery, {count: albumBatchSize, cursor, id: btoa('mediaset:' + mediaset)}, 'grid_media');
                items.push(...(media?.edges || []).map(e => e.node).filter(n => n?.image?.uri));
                cursor = media?.page_info.end_cursor;
            } while (media?.edges.length && media.page_info.has_next_page);

            const index = items.findIndex(m => m.id == mediaId);
            if (index == -1) return id.startsWith('pcb') ? loadVideo(mediaId) : loadPhoto(mediaId);
            data.hoverZoomGalleryIndex = index;
            return Promise.all(items.map(getMediaSrc));
        }

        async function loadVideo(id) {
            const variables = {
                videoID: id, feedbackSource: 41, feedLocation: 'TAHOE', isCrawler: false, privacySelectorRenderLocation: 'COMET_STREAM',
                renderLocation: 'video_channel', streamChainingSection: false, useDefaultActor: false
            };
            return [await query(videoQuery, variables, 'playable_url_quality_hd', 'playable_url')];
        }

        async function loadMarketplaceItem(id) {
            const photos = await query(marketplaceQuery, {targetId: id}, 'listing_photos');
            return photos?.map(p => p.image?.uri) || [];
        }

        // Loads all current stories of a user, starting with the linked one. This doesn't mark them as seen.
        async function loadStories(id, data) {
            const [bucketID, storyId] = id.split('/');
            const bucket = await query(storiesQuery, {bucketID, initialBucketID: bucketID, initialLoad: false}, 'bucket');
            const stories = (bucket?.unified_stories?.edges || []).map(e => {
                const media = e.node?.attachments?.[0]?.media;
                return {id: e.node?.id, src: media?.playable_url_quality_hd || media?.playable_url || media?.image?.uri};
            }).filter(s => s.src);
            data.hoverZoomGalleryIndex = Math.max(stories.findIndex(s => s.id == decodeURIComponent(storyId)), 0);
            return stories.map(s => s.src);
        }

        async function loadProfile(id) {
            const picture = await query(profileQuery, {userID: id}, 'profilePicLarge', 'profilePicNormal');
            return [picture?.uri];
        }

        async function loadUsername(username) {
            const id = findUserId(username);
            return id ? loadProfile(id) : [];
        }

        // First match wins
        const linkTypes = [
            // post with several images or videos
            // https://www.facebook.com/photo/?fbid=1960462544917229&set=pcb.1926832088494656
            // https://www.facebook.com/100064644223057/videos/pcb.1648471193984339/2389410308266715
            [/\/(?:photo(?:\/|\.php)\?fbid=|videos\/)(\d+&set=pcb\.\d+|pcb\.\d+\/\d+)/, loadPost],
            // https://www.facebook.com/photo/?fbid=10232656805626323&set=gm.2536792859813975
            // https://www.facebook.com/photo.php?fbid=288195657198081&set=p.288195657198081&type=3
            [/\/photo(?:\/|\.php)\?(?:.*&)?fbid=(\d+)/, loadPhoto],
            // https://www.facebook.com/upsocllekiwi/videos/196595949967848/
            // https://www.facebook.com/NASA/videos/nasa-best-of-2026/1536636381659400/
            // https://www.facebook.com/watch/?ref=search&v=964373281036797
            // https://www.facebook.com/watch/live/?ref=search&v=716310417225781
            // https://www.facebook.com/reel/948338253095761/
            [/(?:\/videos\/(?:[^/?]+\/)?|\/watch\/(?:live\/)?\?(?:.*&)?v=|\/reel\/)(\d+)(?:[/?&#]|$)/, loadVideo],
            // https://www.facebook.com/marketplace/item/188620124163085/
            [/\/marketplace\/item\/(\d+)/, loadMarketplaceItem],
            // https://www.facebook.com/stories/165128064984632/UzpfSVNDOjExNTY5MjgzNDM5ODg5OTg=/?view_single=false
            [/\/stories\/(\d+\/[^/?#]*)/, loadStories],
            // https://www.facebook.com/profile.php?id=100014884125598
            // https://www.facebook.com/friends/suggestions/?profile_id=100009267692104
            // https://www.facebook.com/watch/100077099961507
            // https://www.facebook.com/marketplace/profile/743742771/
            // https://www.facebook.com/people/The-Longer-View/61597123828029/
            // https://www.facebook.com/groups/169421797651/user/100014884125598/
            [/(?:\/profile\.php\?(?:.*&)?id=|[?&]profile_id=|\/watch\/|\/marketplace\/profile\/|\/people\/[^/]+\/|\/groups\/[^/]+\/user\/)(\d+)/, loadProfile],
            // https://www.facebook.com/sofia.urrea03
            // https://www.facebook.com/watch/expertarchaeologist/
            [/^(?!.*(?:\.php\?|\/photos\/|\/videos\/|\/reel\/)).*facebook\.com\/(?:watch\/)?([^/?#]+)/, loadUsername]
        ];

        $(document).off('.hzFacebook').on('mouseenter.hzFacebook', 'a[href]', async function () {
            const link = $(this), data = link.data(), href = link.prop('href');

            // https://www.facebook.com/media/set/?set=a.1673582744799070&type=3
            const albumId = href.match(/\/media\/set\/.*[?&]set=o?a\.(\d+)/)?.[1];
            const [regex, load] = linkTypes.find(t => t[0].test(href)) || [];
            const id = albumId || (load && href.match(regex)[1]);
            if (!id) return;

            // reuse previous result, unless Facebook reused the link for something else
            if (data.hoverZoomFacebookId != id) {
                if (data.hoverZoomFacebookId) data.hoverZoomSrc = data.hoverZoomGallerySrc = undefined;
                data.hoverZoomFacebookId = id;
                data.hoverZoomFacebookAlbum = albumId && {id: albumId, cursor: null};
            } else if (!albumId) return;

            if (albumId) return loadAlbum(link);

            data.hoverZoomGalleryIndex = 0;
            const srcs = (await load(id, data)).filter(Boolean);
            if (data.hoverZoomFacebookId != id) return;
            if (!srcs.length) {
                data.hoverZoomFacebookId = undefined; // try again on next hover
                return;
            }
            data.hoverZoomSrc = [srcs[data.hoverZoomGalleryIndex]];
            if (srcs.length > 1) data.hoverZoomGallerySrc = srcs.map(src => [src]);
            callback(link, pluginName);
            // Image is displayed if the cursor is still over the link
            hoverZoom.displayPicFromElement(link);
        });

        // Loads the first photos of an album, then more of them as the user gets close to the last one:
        // some albums have thousands of photos
        async function loadAlbum(link) {
            const data = link.data(), album = data.hoverZoomFacebookAlbum;
            if (!album) return;
            clearTimeout(album.timeout);
            if (album.loading || album.complete || !(link.is(hoverZoom.currentLink) || link.is(':hover'))) return;

            if (data.hoverZoomGallerySrc && data.hoverZoomGallerySrc.length - data.hoverZoomGalleryIndex > albumBatchSize) {
                album.timeout = setTimeout(() => loadAlbum(link), 300);
                return;
            }

            album.loading = true;
            const media = await query(albumQuery, {count: albumBatchSize, cursor: album.cursor, id: album.id}, 'grid_media');
            const items = (media?.edges || []).map(e => e.node).filter(n => n?.image?.uri);
            const gallery = (await Promise.all(items.map(getMediaSrc))).map(src => [src]);
            album.loading = false;
            if (!media || data.hoverZoomFacebookAlbum !== album) return;

            album.cursor = media.page_info.end_cursor;
            album.complete = !media.page_info.has_next_page || !gallery.length;
            if (data.hoverZoomGallerySrc) {
                data.hoverZoomGallerySrc.push(...gallery);
            } else if (gallery.length) {
                // start with the photo used as album cover
                const coverId = link.find('img').prop('src')?.match(/\/(\d+_\d+_\d+)/)?.[1];
                const coverIndex = items.findIndex(m => coverId && m.image.uri.includes(coverId));
                data.hoverZoomGalleryIndex = Math.max(coverIndex, 0);
                data.hoverZoomSrc = gallery[data.hoverZoomGalleryIndex];
                data.hoverZoomGallerySrc = gallery;
                callback(link, pluginName);
                // Image is displayed if the cursor is still over the link
                hoverZoom.displayPicFromElement(link);
            }
            loadAlbum(link);
        }

        // marketplace thumbnail
        $(document).on('mouseenter.hzFacebook', 'div[aria-label*=Thumbnail]', function () {
            const link = $(this), src = link.find('img[src]').prop('src');
            if (!src) return;
            link.data().hoverZoomSrc = [src];
            link.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(link);
        });

        // picture of an ad or of a link to another website: the size limit isn't part of the url's signature
        // sample: https://scontent-sjc3-1.xx.fbcdn.net/v/t45.1600-4/870906200_10246146910110180_4593900723999868887_n.jpg?stp=cp0_dst-jpg_fr_q75_spS444_tt6&cstp=mx1080x1080&ctp=p526x296&_nc_cat=110&...
        hoverZoom.urlReplace(res,
            'a[href*="//l.facebook.com/"] img[src*="&ctp="], img[src*="/t45."][src*="&ctp="]',
            /&ctp=[^&]*/,
            '',
            ['a', '']
        );

        // external picture
        // sample: https://external-cdg4-1.xx.fbcdn.net/emg1/v/t13/17155566839907853609?url=https%3A%2F%2Fmedialb.ultimedia.com%2Fmulti%2F3vmlk%2Fqkv5vvz-H.jpg&fb_obo=1&utld=ultimedia.com&stp=c0.5000x0.5000f_dst-emg0_p428x223_q75&ccb=13-1&oh=06_AbHiyEgwgfPxOHT97ht7mHOOSqzWxEaUqnj-CVhgimFCzg&oe=64BEAC98&_nc_sid=e4a1ba
        //      => https://medialb.ultimedia.com/multi/3vmlk/qkv5vvz-H.jpg
        $('img[src*="safe_image.php"]:not(.hoverZoom2), img[src*="?url=http"]:not(.hoverZoom2)').addClass('hoverZoom2').each(function () {
            let src = new URL(this.src).searchParams.get('url');
            if (!src) return;
            src = src.split(/[?&]/)[0];
            // Picasa hosted images
            if (/ggpht\.com|blogspot\.com/.test(src)) {
                src = src.replace(/\/s\d+(-c)?\//, options.showHighRes ? '/s0/' : '/s800/');
            }
            // Youtube images
            if (src.includes('ytimg.com')) {
                src = src.replace(/\/(\d|(hq)?default)\.jpg/, '/0.jpg');
            }

            const img = $(this), parent = img.parents('a'), link = parent.length ? parent : img;
            link.data().hoverZoomSrc = [src, ...(link.data().hoverZoomSrc || [])];
            res.push(link);
        });

        callback($(res), pluginName);
    }
});
