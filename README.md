# ڤیدیۆکلیک (VideoClick)

## دەستپێکردن (٣ هەنگاو)
1. Node.js 18+ دابمەزرێنە: https://nodejs.org
2. **ویندۆز:** دووجار کلیک لە `start.bat` بکە.  **ماک/لینوکس:** `./start.sh`
   (یەکەمجار خۆی yt-dlp دادەگرێت. یان دەستی: `node setup.js`)
3. بیکەرەوە: http://localhost:3000

## باشترین کوالیتی
`ffmpeg` دابمەزرێنە (https://ffmpeg.org). بەبێ ئەو، MP3 دەبێتە m4a و کوالیتی بەرز سنووردارە.

## Docker
    docker build -t videoclick .
    docker run -p 3000:3000 videoclick

## کێشەکان
- نوێکردنەوەی yt-dlp (کاتێک کار ناکات): `node setup.js`
- ئینستاگرام/فەیسبووک/یوتوب داوای چوونەژوورەوە دەکەن: cookies.txt (فۆرماتی Netscape) بخە ناو ئەم فۆلدەرە.
- پۆرت: `PORT=8080 node server.js`
- لەپشت proxy: `TRUST_PROXY=1`
- سنوور: ٢٠ داواکاری/خولەک بۆ هەر IP، ٣ داگرتنی هاوکات، ٥٠٠MB بۆ هەر ڤیدیۆ.

تەنها ڤیدیۆی خۆت یان ئەوانەی ڕێگەپێدراون دابگرە.
