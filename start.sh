#!/bin/sh
cd "$(dirname "$0")"
[ -x bin/yt-dlp ] || node setup.js
node server.js
