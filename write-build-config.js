'use strict';
// Runs before packaging. Bakes a PUBLIC Spotify Client ID into the installer so users don't have to paste one.
// A Client ID is not a secret (PKCE apps have no secret). Leave SPOTIFY_CLIENT_ID unset to skip.
const fs = require('fs');
const id = (process.env.SPOTIFY_CLIENT_ID || '').trim();
fs.writeFileSync(require('path').join(__dirname, 'build-config.json'), JSON.stringify({ clientId: id }));
console.log(id ? 'build-config.json written with Client ID.' : 'build-config.json written (no Client ID; users will enter their own).');
