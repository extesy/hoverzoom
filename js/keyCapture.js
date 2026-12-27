// Runs at document_start, so that Hover Zoom+ gets keys before the page and most other extensions do.
// hoverzoom.js loads later and sets hzKeyListener.
var hzKeyListener = null;
window.addEventListener('keydown', event => hzKeyListener?.(event), true);
window.addEventListener('keyup', event => hzKeyListener?.(event), true);
