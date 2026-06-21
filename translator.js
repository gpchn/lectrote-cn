'use strict';

var https = require('https');
var fs = null;
var path_mod = null;
var translationEnabled = true;
var currentGameId = null;
var memoryCache = new Map();
var cacheDir = null;
var MAX_CACHE_PER_GAME = 2000;
var cacheSaveTimer = null;
var queue = [];
var processing = false;
var activeCount = 0;
var MAX_CONCURRENT = 2;

// Bing API state
var bingIG = null;
var bingIID = null;
var bingToken = null;
var bingKey = null;
var bingSubdomain = 'cn';
var bingTokenExpiry = 0;

var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// --- Init ---
try {
    fs = require('fs');
    path_mod = require('path');
    var electron = require('electron');
    var app = electron.app || (electron.remote && electron.remote.app);
    if (app) {
        cacheDir = path_mod.join(app.getPath('userData'), 'translation-cache');
    } else {
        cacheDir = path_mod.join(process.cwd(), '.translation-cache');
    }
    if (cacheDir && fs && !fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
    }
} catch(e) {}

// --- HTTP helpers (native https, follow redirects) ---
function httpGet(url) {
    return new Promise(function(resolve, reject) {
        https.get(url, { headers: { 'User-Agent': UA }, timeout: 10000 }, function(res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                return httpGet(res.headers.location).then(resolve).catch(reject);
            }
            var body = '';
            res.on('data', function(c) { body += c; });
            res.on('end', function() { resolve(body); });
        }).on('error', reject);
    });
}

function httpPost(url, bodyStr) {
    return new Promise(function(resolve, reject) {
        var u = new URL(url);
        var req = https.request({
            hostname: u.hostname, port: 443,
            path: u.pathname + u.search, method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(bodyStr),
                'User-Agent': UA,
                'Origin': 'https://' + bingSubdomain + '.bing.com',
                'Referer': 'https://' + bingSubdomain + '.bing.com/translator'
            },
            timeout: 10000
        }, function(res) {
            var body = '';
            res.on('data', function(c) { body += c; });
            res.on('end', function() { resolve(body); });
        });
        req.on('error', reject);
        req.on('timeout', function() { req.destroy(); reject(new Error('timeout')); });
        req.write(bodyStr);
        req.end();
    });
}

// --- Bing API ---
function fetchBingToken() {
    if (bingIG && bingToken && Date.now() < bingTokenExpiry) {
        return Promise.resolve();
    }
    return httpGet('https://www.bing.com/translator').then(function(body) {
        var igMatch = body.match(/IG:"([^"]+)"/);
        var iidMatch = body.match(/data-iid="([^"]+)"/);
        var paramsMatch = body.match(/params_AbusePreventionHelper\s?=\s?([^\]]+\])/);
        if (!igMatch || !iidMatch || !paramsMatch) {
            throw new Error('failed to parse Bing page');
        }
        var params = JSON.parse(paramsMatch[1]);
        bingIG = igMatch[1];
        bingIID = iidMatch[1];
        bingKey = params[0];
        bingToken = params[1];
        bingTokenExpiry = Date.now() + params[2];
        console.log('[translator] Bing token acquired');
    });
}

function bingTranslate(text) {
    return fetchBingToken().then(function() {
        var bodyStr = 'fromLang=en&text=' + encodeURIComponent(text) +
            '&token=' + encodeURIComponent(bingToken) +
            '&key=' + bingKey +
            '&to=zh-Hans&tryFetchingGenderDebiasedTranslations=true';

        var apiUrl = 'https://' + bingSubdomain + '.bing.com/ttranslatev3?isVertical=1&IG=' + bingIG + '&IID=' + bingIID;

        return httpPost(apiUrl, bodyStr);
    }).then(function(body) {
        var json = JSON.parse(body);
        if (json[0] && json[0].translations && json[0].translations[0]) {
            return json[0].translations[0].text;
        }
        throw new Error('unexpected response');
    });
}

// --- Game ID ---
function hashString(str) {
    var hash = 0;
    for (var i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
}

// --- Cache ---
function getCachePath(gameId) {
    return cacheDir ? path_mod.join(cacheDir, gameId + '.json') : null;
}

function loadGameCache(gameId) {
    memoryCache.clear();
    var p = getCachePath(gameId);
    if (!p || !fs) return;
    try {
        if (fs.existsSync(p)) {
            var data = JSON.parse(fs.readFileSync(p, 'utf8'));
            var entries = Object.entries(data);
            var start = Math.max(0, entries.length - MAX_CACHE_PER_GAME);
            for (var i = start; i < entries.length; i++) {
                memoryCache.set(entries[i][0], entries[i][1]);
            }
            console.log('[translator] loaded ' + memoryCache.size + ' cached translations');
        }
    } catch(e) {}
}

function saveGameCache() {
    if (!currentGameId || !fs) return;
    var p = getCachePath(currentGameId);
    if (!p) return;
    if (cacheSaveTimer) return;
    cacheSaveTimer = setTimeout(function() {
        cacheSaveTimer = null;
        try {
            if (cacheDir && !fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
            var obj = {};
            memoryCache.forEach(function(v, k) { obj[k] = v; });
            fs.writeFileSync(p, JSON.stringify(obj), 'utf8');
        } catch(e) {}
    }, 1500);
}

function setGame(gamePath, gameSignature) {
    if (currentGameId && memoryCache.size > 0) saveGameCache();
    var newId = gameSignature ? 'sig_' + hashString(gameSignature) : (gamePath ? 'path_' + hashString(gamePath) : 'default');
    if (newId !== currentGameId) {
        currentGameId = newId;
        loadGameCache(newId);
    }
}

// --- Translation queue ---
function translateText(text) {
    if (!text || !text.trim()) return Promise.resolve(text);
    if (!translationEnabled) return Promise.resolve(text);
    if (memoryCache.has(text)) return Promise.resolve(memoryCache.get(text));
    if (text.trim().length < 2) return Promise.resolve(text);

    return new Promise(function(resolve) {
        queue.push({ text: text, resolve: resolve });
        processQueue();
    });
}

function processQueue() {
    if (processing || queue.length === 0 || activeCount >= MAX_CONCURRENT) return;
    processing = true;

    var item = queue.shift();
    activeCount++;

    bingTranslate(item.text)
        .then(function(translated) {
            memoryCache.set(item.text, translated);
            if (memoryCache.size > MAX_CACHE_PER_GAME) {
                memoryCache.delete(memoryCache.keys().next().value);
            }
            saveGameCache();
            item.resolve(translated);
        })
        .catch(function(err) {
            console.error('[translator] error:', err.message || err);
            item.resolve(item.text);
        })
        .then(function() {
            activeCount--;
            processing = false;
            processQueue();
        });
}

function translateLongText(text) {
    if (!text || !translationEnabled) return Promise.resolve(text);
    if (memoryCache.has(text)) return Promise.resolve(memoryCache.get(text));

    var MAX_LENGTH = 900;
    if (text.length <= MAX_LENGTH) return translateText(text);

    var segments = text.split(/(?<=[.!?。！？\n])/);
    var results = [];
    var buffer = '';

    function processNext(idx) {
        if (idx >= segments.length) {
            if (buffer) {
                return translateText(buffer).then(function(t) { results.push(t); return results.join(''); });
            }
            return Promise.resolve(results.join(''));
        }
        var seg = segments[idx];
        if (buffer.length + seg.length > MAX_LENGTH && buffer) {
            return translateText(buffer).then(function(t) { results.push(t); buffer = seg; return processNext(idx + 1); });
        }
        buffer += seg;
        return processNext(idx + 1);
    }
    return processNext(0);
}

function setTranslationEnabled(enabled) { translationEnabled = enabled; }
function isTranslationEnabled() { return translationEnabled; }

function getCached(text) {
    return memoryCache.get(text) || null;
}

module.exports = {
    translateText: translateText,
    translateLongText: translateLongText,
    setTranslationEnabled: setTranslationEnabled,
    isTranslationEnabled: isTranslationEnabled,
    setGame: setGame,
    getCached: getCached
};
