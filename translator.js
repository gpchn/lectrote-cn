'use strict';

var translate_api = null;
var fs = null;
var path_mod = null;
var translationEnabled = true;
var queue = [];
var processing = false;
var MAX_CONCURRENT = 2;
var activeCount = 0;
var cacheSaveTimer = null;

// Per-game cache
var currentGameId = null;
var memoryCache = new Map();
var cacheDir = null;
var MAX_CACHE_PER_GAME = 2000;

// --- Init ---
try {
    translate_api = require('bing-translate-api');
} catch(e) {
    console.log('[translator] bing-translate-api not available');
}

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
    if (!fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
    }
} catch(e) {
    console.log('[translator] persistent cache unavailable:', e.message);
}

// --- Game ID ---
function hashString(str) {
    var hash = 0;
    for (var i = 0; i < str.length; i++) {
        var ch = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + ch;
        hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
}

function getCachePath(gameId) {
    if (!cacheDir) return null;
    return path_mod.join(cacheDir, gameId + '.json');
}

// --- Cache load/save ---
function loadGameCache(gameId) {
    memoryCache.clear();
    var cachePath = getCachePath(gameId);
    if (!cachePath || !fs) return;
    try {
        if (fs.existsSync(cachePath)) {
            var data = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
            var entries = Object.entries(data);
            var start = Math.max(0, entries.length - MAX_CACHE_PER_GAME);
            for (var i = start; i < entries.length; i++) {
                memoryCache.set(entries[i][0], entries[i][1]);
            }
            console.log('[translator] loaded ' + memoryCache.size + ' translations for game ' + gameId);
        }
    } catch(e) {
        console.log('[translator] failed to load cache:', e.message);
    }
}

function saveGameCache() {
    if (!currentGameId || !fs) return;
    var cachePath = getCachePath(currentGameId);
    if (!cachePath) return;
    if (cacheSaveTimer) return;
    cacheSaveTimer = setTimeout(function() {
        cacheSaveTimer = null;
        try {
            if (!cacheDir || !fs.existsSync(cacheDir)) {
                fs.mkdirSync(cacheDir, { recursive: true });
            }
            var obj = {};
            memoryCache.forEach(function(val, key) { obj[key] = val; });
            fs.writeFileSync(cachePath, JSON.stringify(obj), 'utf8');
        } catch(e) {
            console.log('[translator] failed to save cache:', e.message);
        }
    }, 1500);
}

// --- Game switching ---
function setGame(gamePath, gameSignature) {
    // Save old cache first
    if (currentGameId && memoryCache.size > 0) {
        saveGameCache();
    }

    // Determine new game ID (prefer signature, fallback to path hash)
    var newId;
    if (gameSignature) {
        newId = 'sig_' + hashString(gameSignature);
    } else if (gamePath) {
        newId = 'path_' + hashString(gamePath);
    } else {
        newId = 'default';
    }

    if (newId !== currentGameId) {
        currentGameId = newId;
        loadGameCache(newId);
    }
}

// --- Translation ---
function translateText(text) {
    if (!text || !text.trim()) return Promise.resolve(text);
    if (!translationEnabled || !translate_api) return Promise.resolve(text);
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

    translate_api.translate(item.text, 'en', 'zh-Hans')
        .then(function(res) {
            var translated = res.translation || item.text;
            memoryCache.set(item.text, translated);
            if (memoryCache.size > MAX_CACHE_PER_GAME) {
                var firstKey = memoryCache.keys().next().value;
                memoryCache.delete(firstKey);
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
    if (!text || !translationEnabled || !translate_api) return Promise.resolve(text);

    // Fast path: check cache first
    if (memoryCache.has(text)) return Promise.resolve(memoryCache.get(text));

    var MAX_LENGTH = 900;
    if (text.length <= MAX_LENGTH) {
        return translateText(text);
    }

    var segments = text.split(/(?<=[.!?。！？\n])/);
    var results = [];
    var buffer = '';

    function processNext(idx) {
        if (idx >= segments.length) {
            if (buffer) {
                return translateText(buffer).then(function(t) {
                    results.push(t);
                    return results.join('');
                });
            }
            return Promise.resolve(results.join(''));
        }
        var seg = segments[idx];
        if (buffer.length + seg.length > MAX_LENGTH && buffer) {
            return translateText(buffer).then(function(t) {
                results.push(t);
                buffer = seg;
                return processNext(idx + 1);
            });
        }
        buffer += seg;
        return processNext(idx + 1);
    }

    return processNext(0);
}

// --- Controls ---
function setTranslationEnabled(enabled) {
    translationEnabled = enabled;
}

function isTranslationEnabled() {
    return translationEnabled;
}

module.exports = {
    translateText: translateText,
    translateLongText: translateLongText,
    setTranslationEnabled: setTranslationEnabled,
    isTranslationEnabled: isTranslationEnabled,
    setGame: setGame
};
