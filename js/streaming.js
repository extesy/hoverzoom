// Playback of adaptive streams (HLS & MPEG-DASH) with hls.js.
// This file is loaded along with hls.js, only when a stream is played:
// - in web pages: see 'loadStreaming' in background.js
// - in html/viewer.html

// rendition of the adaptive stream played by hls.js with the best resolution
// (ties are resolved by bitrate), so that videos are displayed with the best
// possible resolution just like images are displayed at their natural size
function getBestHlsLevel(hls) {
    if (!hls || !hls.levels || !hls.levels.length) return undefined;
    let best = hls.levels[0];
    for (let i = 1; i < hls.levels.length; i++) {
        const level = hls.levels[i];
        const area = (level.width || 0) * (level.height || 0);
        const bestArea = (best.width || 0) * (best.height || 0);
        if (area > bestArea || (area === bestArea && (level.bitrate || 0) > (best.bitrate || 0))) {
            best = level;
        }
    }
    return best;
}

// Play a stream (.m3u8 or .mpd) in a video element, then return the instance of hls.js that plays it.
// onSegment is called with the type ('audio', 'video' or 'audiovideo') and the data of every segment,
// onError when the stream can't be played.
function playStream(video, url, { debug = false, log = () => {}, onSegment = () => {}, onError = () => {} } = {}) {
    const hls = new Hls({
        debug: debug,
        autoStartLoad: false,
        enableWorker: location.protocol.startsWith('http'), // not allowed in the pages of the extension
    });

    // MP4 buffering
    // ref: https://github.com/huzhlei/DASH-to-HLS-Playback
    hls.on(Hls.Events.BUFFER_APPENDING, function(event, data) {
        onSegment(data.type, data.data);
    });

    hls.on(Hls.Events.ERROR, function(event, data) {
        log(`event: ${event}`);
        log(`type: ${data.type}`);
        log(`reason: ${data.reason}`);
        log(`details: ${data.details}`);
        if (data.response) {
            log(`response.data: ${data.response.data}`);
            // retry in case of DASH-MPD
            if (data.response.data && data.response.data.indexOf('MPD') != -1) {
                // convert MPD to M3U8 playlist then feed it to HLS
                let playlist;
                try {
                    const mpdInfo = extractMpdInfo(data.response.data);
                    log(`MpdInfo: ${mpdInfo}`);
                    // extract base url
                    // e.g: https://scontent-cdg4-3.xx.fbcdn.net/.../live-dash/dash-abr3/794256226039541.mpd?ccb=2-4&ms=m_CTPAL&sc_t=1
                    // => https://scontent-cdg4-3.xx.fbcdn.net/.../live-dash/dash-abr3/
                    let baseUrl = data.url.split('?')[0];
                    baseUrl = baseUrl.substring(0, baseUrl.lastIndexOf('/') + 1);
                    baseUrl = baseUrl.replace('/live-dash/', '/live-dash/ID/'); // needed for Facebook live
                    playlist = createMasterPlaylist(mpdInfo, createMediaPlaylist(mpdInfo, baseUrl));
                } catch (error) {
                    // the manifest can't be converted, so the stream can't be played
                    log(`MPD conversion failed: ${error}`);
                    onError(data);
                    return;
                }
                hls.loadSource(playlist);
                hls.attachMedia(video);
                return;
            }
        }
        // the stream can't be played (a DASH manifest is reported as an error too, then played above)
        if (data.fatal) onError(data);
    });

    // always play the best rendition available (best possible resolution)
    // and keep the decoded rendition stable during playback
    hls.on(Hls.Events.MANIFEST_PARSED, function() {
        const best = getBestHlsLevel(hls);
        if (best) {
            hls.loadLevel = hls.levels.indexOf(best);
        }
        hls.startLoad();
    });

    hls.loadSource(url);
    hls.attachMedia(video);
    return hls;
}

// <-- original code from : https://github.com/huzhlei/DASH-to-HLS-Playback/blob/master/conversion.js
function extractMpdInfo(textToDec)
{
    var reg = /(\w+)=\"(.*?)\"/g; // find the pattern [xxx="yyy"], remember xxx and yyy
    var key = [];
    var item = [];
    var array;
    while((array = reg.exec(textToDec)) !== null)
    {
        key.push(array[1]);	// push into array
        item.push(array[2]);
    }
    return [key,item];
}

function createMediaPlaylist(MpdInfo, url)
{
    var header = "#EXTM3U\n" + "#EXT-X-VERSION:6\n";
    var tail = "#EXT-X-ENDLIST\n";
    var mediaPlaylistBlob = [];

    var key = MpdInfo[0];
    var item = MpdInfo[1];

    var videoKey = new RegExp('video');
    var audioKey = new RegExp('audio');
    var idx = key.indexOf('mimeType');
    while (idx != -1)
    {
        var segmentType = item[idx];

        // #EXT-X-TARGETDURATION:
        var rawDuration = item[key.indexOf('duration')] || '30000S';   // use period's total duration as upper bound of media segments, default duration: 30000s
        var timePatternFull = /(\d*)H(\d*)M(.*)S/;
        var timePatternSec = /(\d*)S/;
        var time = timePatternFull.exec(rawDuration);
        if (time)
        {
            var maxDuration = parseFloat(time[1]) * 3600 + parseFloat(time[2]) * 60 + parseFloat(time[3]);
        }
        else
        {
            var time = timePatternSec.exec(rawDuration);
            var maxDuration = parseFloat(time[1]);
        }
        var maxSegmentDuration = '#EXT-X-TARGETDURATION:' + maxDuration + '\n';

        // #EXT-X-MEDIA-SEQUENCE:
        var firstSequence = item[key.indexOf('startNumber', idx)] || 100;   // by default, number starts from 100
        var startSequence = '#EXT-X-MEDIA-SEQUENCE:' + firstSequence + '\n';

        // #EXT-X-PLAYLIST-TYPE:EVENT
        switch (item[key.indexOf('type')])
        {
            case 'static':
                var playlistType = '#EXT-X-PLAYLIST-TYPE:EVENT\n';  // VOD
                break;
            case 'live':
                var playlistType = '#EXT-X-PLAYLIST-TYPE:EVENT\n';
                break;
            default:
                var playlistType = '#EXT-X-PLAYLIST-TYPE:EVENT\n';
                break;
        }

        // #EXT-X-MAP:URI="tears_of_steel_1080p_1000k_h264_dash_track1_init.mp4"
        var mapInit = '#EXT-X-MAP:URI="' + url.substring(0, url.lastIndexOf('/') + 1) + item[key.indexOf('initialization', idx)] + '"\n';

        // #EXT-X-MLB-INFO:max-bw=999120,duration=4.000
        // totalDuration
        var rawtotalDuration = item[key.indexOf('mediaPresentationDuration')];
        var totalTime = timePatternFull.exec(rawDuration);
        if (totalTime)
        {
            var totalDuration = parseFloat(totalTime[1]) * 3600 + parseFloat(totalTime[2]) * 60 + parseFloat(totalTime[3]);
        }
        else
        {
            var totalTime = timePatternSec.exec(rawDuration);
            var totalDuration = parseFloat(totalTime[1]);
        }
        var info = '#EXT-X-MLB-INFO:' + 'max-bw=' + item[key.indexOf('bandwidth', idx)] + ',duration=' + totalDuration + '\n';

        var segmentsName = item[key.indexOf('media', idx)];
        var segmentDuration = parseFloat(item[key.indexOf('duration', idx)] || item[key.indexOf('FBAverageDuration', idx)] || 2000) / parseFloat(item[key.indexOf('timescale', idx)]); // Facebook uses "FBAverageDuration" instead of "duration"
        var numSegment = Math.ceil(totalDuration/segmentDuration);    // how many segments of the representation
        var segmentUnit = "";
        var i, inf, segment;

        if (videoKey.test(segmentType))
        {
            for (i = firstSequence; i <= numSegment; i++)
            {
                if (i === numSegment)
                {
                    segmentDuration = totalDuration - segmentDuration * (numSegment - 1);
                }
                // #EXTINF
                inf = '#EXTINF:' + segmentDuration  + '\n';
                // tears_of_steel_1080p_1000k_h264_dash_track1_$Number$.m4s
                segment = url.substring(0, url.lastIndexOf('/') + 1) + segmentsName.replace(/\$.*?\$/,i) + '\n';
                segmentUnit += inf + segment;
            }

           // #EXT-X-MLB-VIDEO-INFO:codecs="avc1.640028",width="1920",height="1080",sar="1:1",frame-duration=12288
           var video_info = '#EXT-X-MLB-VIDEO-INFO:' + 'codecs="' + item[key.indexOf('codecs', idx)] + '",' + 'width="' + item[key.indexOf('width', idx)] + '",' + 'height="' + item[key.indexOf('height', idx)] + '",' + 'sar="' + item[key.indexOf('sar', idx)] + '",' + 'frame-duration=' + item[key.indexOf('timescale', idx)] + '\n';

           var output = maxSegmentDuration + startSequence + playlistType + mapInit + segmentUnit + video_info + info;
        }
        else if (audioKey.test(segmentType))
        {
            for (i = firstSequence; i <= numSegment; i++)
            {
                if (i === numSegment)
                {
                    segmentDuration = totalDuration - segmentDuration * (numSegment - 1);
                }
                // #EXTINF:2.000
                inf = '#EXTINF:' + segmentDuration  + '\n';
                // tears_of_steel_1080p_1000k_h264_dash_track1_$Number$.m4s
                segment = url.substring(0, url.lastIndexOf('/') + 1) + segmentsName.replace(/\$.*?\$/,i) +'\n';
                segmentUnit += inf + segment;
            }

            // #EXT-X-MLB-AUDIO-INFO:codecs="mp4a.40.2",audioSamplingRate="48000"
            var audio_info = '#EXT-X-MLB-AUDIO-INFO:' + 'codecs="' + item[key.indexOf('codecs', idx)] + '",' + 'audioSamplingRate="' + item[key.indexOf('audioSamplingRate', idx)] + '"\n';

            // #EXT-X-MLB-AUDIO-CHANNEL-INFO:schemeIdUri="urn:mpeg:dash:23003:3:audio_channel_configuration:2011",value="2"
            var channel_info = '#EXT-X-MLB-AUDIO-CHANNEL-INFO:schemeIdUri="' + item[key.indexOf('schemeIdUri', idx)] + '",' + 'value="' + item[key.indexOf('value', idx)] + '\n';

            var output = maxSegmentDuration + startSequence + playlistType + mapInit + segmentUnit + audio_info + channel_info + info;
        }

        idx = key.indexOf('mimeType', idx + 1);
        mediaPlaylistBlob.push(saveTextAsBlob(header + output + tail));
    }
    return mediaPlaylistBlob;
}

function createMasterPlaylist(MpdInfo, mediaPlaylistBlob)
{
    var header = "#EXTM3U\n" + "#EXT-X-VERSION:6\n";
    var output = header;

    var key = MpdInfo[0];
    var item = MpdInfo[1];
    // segment type
    var videoKey = new RegExp('video');
    var audioKey = new RegExp('audio');
    var idx = key.indexOf('mimeType');
    var j = 0;
    while (idx != -1)
    {
        var segmentType = item[idx];

        if (videoKey.test(segmentType))
        {
            // video segments
            var videoMasterInfo = '#EXT-X-STREAM-INF:AUDIO="audio",'; // audio name be improved according to audio segments!
            videoMasterInfo += 'CODECS="' + item[key.indexOf('codecs', idx)] + '",';
            videoMasterInfo += 'RESOLUTION=' + item[key.indexOf('width', idx)] + '*' + item[key.indexOf('height', idx)] + ',';
            if (key.indexOf('frameRate', idx) !== -1)
            {
            videoMasterInfo += 'FRAME_RATE=' + item[key.indexOf('frameRate', idx)] + ',';
            }
            videoMasterInfo += 'BANDWIDTH=' + item[key.indexOf('bandwidth', idx)];

            var mediaRep = item[key.indexOf('media', idx)];	// may need improvement
            var videoMediaPlaylist = mediaPlaylistBlob[j];
            j = j + 1;
            output += videoMasterInfo + '\n' + videoMediaPlaylist + '\n';
        }
        else if (audioKey.test(segmentType))
        {
            // audio segments
            var mediaRep = item[key.indexOf('media', idx)];
            var audioMaster = '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",URI="' + mediaPlaylistBlob[j] + '"\n';
            output += audioMaster;
        }
        idx = key.indexOf('mimeType', idx + 1);
    }
    return saveTextAsBlob(output);
}

function saveTextAsBlob(textToSave)
{
    var textToSaveAsBlob = new Blob([textToSave], {type:"text/plain"});
    return window.URL.createObjectURL(textToSaveAsBlob);
}
// -->
