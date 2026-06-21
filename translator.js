'use strict';

var translate_api = null;
var fs = null;
var path_mod = null;
var cache = new Map();
var MAX_CACHE_SIZE = 2000;
var translationEnabled = true;
var queue = [];
var processing = false;
var MAX_CONCURRENT = 2;
var activeCount = 0;
var cacheFilePath = null;
var cacheDirty = false;
var cacheSaveTimer = null;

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
        cacheFilePath = path_mod.join(app.getPath('userData'), 'translation-cache.json');
    } else {
        // Fallback: use current directory for non-Electron context
        cacheFilePath = path_mod.join(process.cwd(), '.translation-cache.json');
    }
    loadCache();
} catch(e) {
    console.log('[translator] persistent cache unavailable:', e.message);
}

function loadCache() {
    if (!cacheFilePath || !fs) return;
    try {
        if (fs.existsSync(cacheFilePath)) {
            var data = JSON.parse(fs.readFileSync(cacheFilePath, 'utf8'));
            var entries = Object.entries(data);
            // Load most recent entries up to max
            var start = Math.max(0, entries.length - MAX_CACHE_SIZE);
            for (var i = start; i < entries.length; i++) {
                cache.set(entries[i][0], entries[i][1]);
            }
            console.log('[translator] loaded ' + cache.size + ' cached translations');
        }
    } catch(e) {
        console.log('[translator] failed to load cache:', e.message);
    }
}

function saveCache() {
    if (!cacheFilePath || !fs) return;
    if (cacheSaveTimer) return;
    cacheSaveTimer = setTimeout(function() {
        cacheSaveTimer = null;
        try {
            var obj = {};
            cache.forEach(function(val, key) { obj[key] = val; });
            fs.writeFileSync(cacheFilePath, JSON.stringify(obj), 'utf8');
            console.log('[translator] saved ' + cache.size + ' translations to cache');
        } catch(e) {
            console.log('[translator] failed to save cache:', e.message);
        }
    }, 2000);
}

function translateText(text) {
    if (!text || !text.trim()) return Promise.resolve(text);
    if (!translationEnabled || !translate_api) return Promise.resolve(text);
    if (cache.has(text)) return Promise.resolve(cache.get(text));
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
            cache.set(item.text, translated);
            cacheDirty = true;
            if (cache.size > MAX_CACHE_SIZE) {
                var firstKey = cache.keys().next().value;
                cache.delete(firstKey);
            }
            if (cacheDirty) {
                saveCache();
                cacheDirty = false;
            }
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
    isTranslationEnabled: isTranslationEnabled
};
