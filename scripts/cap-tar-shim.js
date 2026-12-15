// @capacitor/cli 6 expects tar 6 (default export); npm resolves tar 7.
const tar = require('tar');
if (!tar.default) Object.defineProperty(tar, 'default', { value: tar });
