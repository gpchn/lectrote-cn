'use strict';

var translate_api = null;
try {
    translate_api = require('bing-translate-api');
} catch(e) {
    console.log('bing-translate-api not available, translation disabled');
}

var cache = new Map();
var MAX_CACHE_SIZE = 1000;
var translationEnabled = true;
var queue = [];
var processing = false;
var MAX_CONCURRENT = 2;
var activeCount = 0;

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
            if (cache.size > MAX_CACHE_SIZE) {
                var firstKey = cache.keys().next().value;
                cache.delete(firstKey);
            }
            item.resolve(translated);
        })
        .catch(function(err) {
            console.error('Translation error:', err);
            item.resolve(item.text);
        })
        .finally(function() {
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
    var translatedSegments = [];
    var buffer = '';

    function processSegment(idx) {
        if (idx >= segments.length) {
            return Promise.resolve(translatedSegments.join('') + buffer);
        }
        var segment = segments[idx];
        if (buffer.length + segment.length > MAX_LENGTH) {
            if (buffer) {
                return translateText(buffer).then(function(translated) {
                    translatedSegments.push(translated);
                    buffer = segment;
                    return processSegment(idx + 1);
                });
            }
            buffer = segment;
            return processSegment(idx + 1);
        }
        buffer += segment;
        return processSegment(idx + 1);
    }

    return processSegment(0).then(function(result) {
        if (buffer) {
            return translateText(buffer).then(function(translated) {
                return translatedSegments.join('') + translated;
            });
        }
        return result;
    });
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
