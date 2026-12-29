window.NOTE_COLORS = {
    default: { label: 'Default', bg: 'bg-white dark:bg-gray-800', border: 'border-gray-200 dark:border-gray-700', circle: 'bg-white border-gray-300', thumb: '#d1d5db', thumbDark: '#4b5563' },
    red:     { label: 'Red',     bg: 'bg-red-100 dark:bg-red-900', border: 'border-red-300 dark:border-red-800', circle: 'bg-red-200', thumb: '#fca5a5', thumbDark: '#b91c1c' },
    orange:  { label: 'Orange',  bg: 'bg-orange-100 dark:bg-orange-900', border: 'border-orange-300 dark:border-orange-800', circle: 'bg-orange-200', thumb: '#fdba74', thumbDark: '#c2410c' },
    yellow:  { label: 'Yellow',  bg: 'bg-yellow-100 dark:bg-yellow-900', border: 'border-yellow-300 dark:border-yellow-800', circle: 'bg-yellow-200', thumb: '#fde047', thumbDark: '#a16207' },
    green:   { label: 'Green',   bg: 'bg-green-100 dark:bg-green-900', border: 'border-green-300 dark:border-green-800', circle: 'bg-green-200', thumb: '#86efac', thumbDark: '#15803d' },
    teal:    { label: 'Teal',    bg: 'bg-teal-100 dark:bg-teal-900', border: 'border-teal-300 dark:border-teal-800', circle: 'bg-teal-200', thumb: '#5eead4', thumbDark: '#0f766e' },
    blue:    { label: 'Blue',    bg: 'bg-slate-100 dark:bg-slate-900', border: 'border-slate-300 dark:border-slate-800', circle: 'bg-slate-200', thumb: '#94a3b8', thumbDark: '#475569' },
    purple:  { label: 'Purple',  bg: 'bg-purple-100 dark:bg-purple-900', border: 'border-purple-300 dark:border-purple-800', circle: 'bg-purple-200', thumb: '#d8b4fe', thumbDark: '#7e22ce' },
    pink:    { label: 'Pink',    bg: 'bg-pink-100 dark:bg-pink-900', border: 'border-pink-300 dark:border-pink-800', circle: 'bg-pink-200', thumb: '#f9a8d4', thumbDark: '#be185d' },
    brown:   { label: 'Brown',   bg: 'bg-stone-100 dark:bg-stone-900', border: 'border-stone-300 dark:border-stone-800', circle: 'bg-stone-200', thumb: '#d6d3d1', thumbDark: '#44403c' },
    gray:    { label: 'Gray',    bg: 'bg-gray-200 dark:bg-gray-700', border: 'border-gray-400 dark:border-gray-600', circle: 'bg-gray-400', thumb: '#9ca3af', thumbDark: '#374151' },
};

window.formatUrlsInText = (text) => {
    if (!text) return '';
    // Match Markdown links or raw URLs
    const combinedRegex = /(\[.*?\]\(.*?\))|(https?:\/\/[^\s]+)/g;
    return text.replace(combinedRegex, (match, markdownLink, rawUrl) => {
        if (markdownLink) return markdownLink; // Return existing link as-is
        try {
            const urlObj = new URL(rawUrl);
            return `[${urlObj.hostname.replace('www.', '')}](${rawUrl})`;
        } catch (e) {
            return `[Link](${rawUrl})`;
        }
    });
};

window.generateNoteId = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from(crypto.getRandomValues(new Uint32Array(20)), n => chars[n % chars.length]).join('');
};

window.generateShortId = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 4; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
};

window.hashPin = async (pin) => {
    const encoder = new TextEncoder();
    const data = encoder.encode(pin);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
};

window.cleanData = (obj) => {
    // If it's not a plain object or array, return it as is (e.g. Date, Firestore types)
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj.constructor !== Object && !Array.isArray(obj)) return obj;

    const newObj = Array.isArray(obj) ? [] : {};
    Object.keys(obj).forEach(key => {
        const value = obj[key];
        if (value === undefined) return;
        newObj[key] = window.cleanData(value);
    });
    return newObj;
};

window.vibrate = (pattern = 50) => {
    if (navigator.vibrate) {
        navigator.vibrate(pattern);
    }
};

window.fetchTitle = async (url) => {
    // 1. YouTube specialized handler (oEmbed)
    if (url.includes('youtube.com/') || url.includes('youtu.be/')) {
        try {
            const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
            if (res.ok) {
                const data = await res.json();
                if (data.title) return data.title;
            }
        } catch (e) {
            console.warn("YouTube oEmbed failed, falling back to proxy", e);
        }
    }

    // 2. Multi-proxy strategy and generic parsing
    const proxies = [
        { name: 'AllOrigins', url: (u) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, json: true },
        { name: 'CorsProxy', url: (u) => `https://corsproxy.io/?${encodeURIComponent(u)}`, json: false }
    ];

    const parseTitleFromHtml = (html) => {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        // Priority: OpenGraph -> Twitter -> Title Tag
        let title = doc.querySelector('meta[property="og:title"]')?.content || 
                    doc.querySelector('meta[name="twitter:title"]')?.content ||
                    doc.title;
        
        if (title) {
            // Clean up common suffixes and whitespace
            return title.replace(/\s*-\s*(YouTube|Google Search|Wikipedia|Facebook|Twitter|Amazon\.com)$/i, '').trim();
        }
        return null;
    };

    for (const proxy of proxies) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);
            
            const response = await fetch(proxy.url(url), { signal: controller.signal });
            clearTimeout(timeoutId);

            if (response.ok) {
                let html;
                if (proxy.json) {
                    const data = await response.json();
                    html = data.contents;
                } else {
                    html = await response.text();
                }

                if (html) {
                    const title = parseTitleFromHtml(html);
                    if (title) return title;
                }
            }
        } catch (e) {
            console.error(`${proxy.name} failed for ${url}:`, e);
        }
    }

    // Final Fallback: Return URL hostname
    try {
        const urlObj = new URL(url);
        return urlObj.hostname.replace('www.', '');
    } catch (e) {
        return url;
    }
};

window.processInlineFormatting = (text) => {
    if (!text) return '';

    // Links & Images. Quotes are escaped so note text can never add attributes to the tag.
    const escapeAttr = (value) => value.replace(/"/g, '&quot;');
    text = text.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (match, p1, p2, p3) => {
        if (p1 === '!') return `<img src="${escapeAttr(p3)}" alt="${escapeAttr(p2)}" />`;
        if (!p2) return match;
        if (/^\s*(javascript|vbscript|data):/i.test(p3)) return match;
        p3 = escapeAttr(p3);
        const isInternal = p3.startsWith('internal://');
        return `\u200B<a href="${p3}" class="${isInternal ? 'internal-link' : ''}">${p2}</a>\u200B`;
    });
    
    // Internal Links (must be preceded by start of line, whitespace, or open punctuation)
    text = text.replace(/(^|[\s"'(\[])(?:::)([a-z0-9]{4,})\b/gi, (match, prefix, id) => {
        return `${prefix}\u200B<a href="internal://${id}" class="internal-link">::${id}</a>\u200B`; 
    });

    // Protect all HTML tags from bold/italic parsing so underscores in URLs or attributes are not mangled
    const tags = [];
    text = text.replace(/<[^>]+>/g, (tag) => {
        tags.push(tag);
        return `\x00TAG${tags.length - 1}\x00`;
    });

    // Bold, Italic (safe on text content only)
    text = text.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    text = text.replace(/_([^_]+)_/g, '<i>$1</i>');

    // Restore protected HTML tags
    text = text.replace(/\x00TAG(\d+)\x00/g, (_, i) => tags[Number(i)]);

    return text;
};

// --- Links between notes ---
// The id in internal://abcd or ::abcd, or null for any other link
window.noteLinkId = (href) => /^(?:internal:\/\/|::)(.+)$/i.exec(href || '')?.[1] || null;

// Links can be typed in capitals, so find the note they mean and use its own id
window.resolveNoteId = (id, notes) =>
    (notes.find(n => n.id === id) || notes.find(n => n.shortId?.toLowerCase() === id.toLowerCase()))?.id || id;

// --- Folding sub-items ---
// A folded item is remembered by its text, not its line number: line numbers shift as a note is
// edited, which would fold the wrong item. Items with the same text are told apart by a counter.
const createFoldKeys = () => {
    const seen = {};
    return (text, isChecked) => {
        const key = `${isChecked ? 'x' : '-'}${text.replace(/\u200B/g, '').replace(/\s+/g, ' ').trim()}`;
        seen[key] = (seen[key] || 0) + 1;
        return seen[key] > 1 ? `${key}#${seen[key]}` : key;
    };
};
const escapeKey = (key) => key.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const htmlToText = (html) => html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// The number is drawn with CSS, so it can never become part of the note's text
const foldToggleHtml = (isFolded, count) => {
    const label = `${isFolded ? 'Show' : 'Hide'} ${count} sub-item${count > 1 ? 's' : ''}`;
    return `<span class="list-toggle ${isFolded ? 'is-collapsed' : ''}" contenteditable="false" role="button" aria-expanded="${!isFolded}" aria-label="${label}" title="${label}" data-count="${count}"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg></span>`;
};
const countSubItems = (levels, i) => {
    let end = i + 1;
    while (end < levels.length && levels[end] > levels[i]) end++;
    return end - i - 1;
};

const listItemsOf = (list) => [...list.children].filter(el => el.tagName === 'LI' && !el.classList.contains('task-line-phantom'));
const indentOf = (li) => parseInt(li.getAttribute('data-indent') || '0');
const isFolded = (li) => !!li.querySelector(':scope > .list-toggle.is-collapsed');

// The items hidden under a folded item. They travel with it when it moves.
window.foldedSubItems = (li) => {
    if (!isFolded(li)) return [];
    const items = listItemsOf(li.parentNode), i = items.indexOf(li);
    return items.slice(i + 1, i + 1 + countSubItems(items.map(indentOf), i));
};

// Brings the arrows in the editor up to date with its lists, and returns the folded items' keys.
// If editing put a visible item under a folded one, that one opens: text never vanishes mid-edit.
window.refreshFolds = (root) => {
    const folded = new Set(), foldKey = createFoldKeys();
    root.querySelectorAll('.task-list, .bullet-list').forEach(list => {
        const items = listItemsOf(list), levels = items.map(indentOf);
        let hiddenUntil = 0;
        items.forEach((li, i) => {
            const content = li.querySelector('.task-content, .bullet-content');
            const key = foldKey(content?.textContent || '', li.getAttribute('data-checked') === 'true');
            const count = countSubItems(levels, i);
            const toggle = li.querySelector(':scope > .list-toggle');
            const fold = isFolded(li) && count > 0 && items.slice(i + 1, i + 1 + count).every(sub => sub.classList.contains('is-hidden'));
            if (count === 0) toggle?.remove();
            else if (!toggle || toggle.getAttribute('aria-expanded') !== String(!fold) || toggle.dataset.count !== String(count)) {
                toggle?.remove();
                content?.insertAdjacentHTML('afterend', foldToggleHtml(fold, count));
            }
            li.classList.toggle('is-hidden', i < hiddenUntil);
            if (fold) { hiddenUntil = Math.max(hiddenUntil, i + 1 + count); folded.add(key); }
        });
    });
    return folded;
};

window.toggleFold = (li) => {
    const open = isFolded(li);
    const items = listItemsOf(li.parentNode), i = items.indexOf(li);
    li.querySelector(':scope > .list-toggle').classList.toggle('is-collapsed', !open);
    // Opening shows the direct sub-items; refreshFolds then hides what is under folded ones again
    items.slice(i + 1, i + 1 + countSubItems(items.map(indentOf), i)).forEach(sub => sub.classList.add('is-hidden'));
};

// Set maxItems only for previews: the editor saves what it shows, so it must show every line
window.parseMarkdown = (text, collapsedLines = new Set(), hideCompleted = false, maxItems = Infinity, showMoreDecoration = false, showCompletedCount = false) => {
    if (!text) return '<div><br></div>';
    
    let html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // Drop link-dialog markers that older versions could leave behind in saved notes
    html = html.replace(/&lt;span id="pending-link-\d+".*?&gt;(.*?)&lt;\/span&gt;/g, '$1');

    const lines = html.split('\n');
    let output = '';
    let listType = null;
    let taskBuffer = [];
    let groupCounter = 0;
    let totalItemsRendered = 0;
    let foldedAway = 0; // Items a preview leaves out because they are folded
    const foldKey = createFoldKeys();
    let totalCompletedCount = 0;

    const gripIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="5" r="1"></circle><circle cx="9" cy="12" r="1"></circle><circle cx="9" cy="19" r="1"></circle><circle cx="15" cy="5" r="1"></circle><circle cx="15" cy="12" r="1"></circle><circle cx="15" cy="19" r="1"></circle></svg>`;

    const flushTaskBuffer = () => {
        if (taskBuffer.length === 0) return;
        
        groupCounter++;
        const groupId = `g${Date.now()}-${groupCounter}`;
        
        const blockCompletedCount = taskBuffer.filter(t => t.isChecked).length;
        totalCompletedCount += blockCompletedCount;

        // Calculate parent-child mapping for items in this contiguous buffer
        const parents = [];
        const activeAncestors = [];
        taskBuffer.forEach((item, i) => {
            activeAncestors[item.level] = i;
            if (item.level > 0) {
                parents[i] = activeAncestors[item.level - 1] !== undefined ? activeAncestors[item.level - 1] : -1;
            } else {
                parents[i] = -1;
            }
        });

        // Determine which items should be rendered in the Completed list
        // and which of those are "phantom" items (unchecked parents of checked sub-items)
        const completedRenderSet = new Set();
        const phantomSet = new Set();

        taskBuffer.forEach((item, i) => {
            if (item.isChecked) {
                completedRenderSet.add(i);
                // Traverse upwards to add unchecked ancestors as phantoms
                let curr = parents[i];
                while (curr !== -1) {
                    if (!taskBuffer[curr].isChecked) {
                        phantomSet.add(curr);
                    }
                    completedRenderSet.add(curr);
                    curr = parents[curr];
                }
            }
        });

        const collapseStack = [];

        const renderItem = (item, idx, arr, isPhantom = false) => {
            if (totalItemsRendered >= maxItems) return '';
            
            const finalContent = window.processInlineFormatting(item.content) || '<br>';
            const subCount = isPhantom ? 0 : countSubItems(arr.map(t => t.level), idx);
            const key = isPhantom ? null : foldKey(htmlToText(finalContent), item.isChecked);
            const isCollapsed = subCount > 0 && collapsedLines.has(key);
            
            while (collapseStack.length > 0 && collapseStack[collapseStack.length - 1].level >= item.level) {
                collapseStack.pop();
            }
            
            const isHidden = collapseStack.some(c => c.isCollapsed);
            
            if (isCollapsed) {
                collapseStack.push({ level: item.level, isCollapsed: true });
            }

            if (isHidden && hideCompleted) { foldedAway++; return ''; }
            const hiddenClass = isHidden ? 'is-hidden' : '';
            const toggle = subCount > 0 ? foldToggleHtml(isCollapsed, subCount) : '';
            const deleteBtn = (hideCompleted || isPhantom) ? '' : `<span class="task-delete" contenteditable="false" title="Delete Item">×</span>`;
            const handle = (hideCompleted || isPhantom) ? '' : `<span class="task-handle" contenteditable="false" title="Drag to reorder" style="flex-shrink: 0; margin-right: 4px;">${gripIcon}</span>`;
            const indentSize = (hideCompleted || isPhantom) ? 16 : 24;
            
            const isCheckedStr = isPhantom ? "false" : String(item.isChecked);
            const phantomClass = isPhantom ? "task-line-phantom opacity-40 pointer-events-none select-none" : "";

            totalItemsRendered++;
            return `<li class="task-line ${hiddenClass} ${phantomClass}" data-checked="${isCheckedStr}" data-indent="${item.level}" data-group-id="${groupId}" data-line-index="${item.originalIndex}"${subCount > 0 ? ` data-fold-key="${escapeKey(key)}"` : ''}${item.isPlaceholder ? ' data-placeholder="true"' : ''} style="margin-left: ${item.level * indentSize}px; list-style: none; display: flex; align-items: flex-start;">${handle}<span class="task-checkbox" contenteditable="false" style="flex-shrink: 0; ${isPhantom ? 'opacity: 0.6; pointer-events: none;' : ''}"></span><span class="task-content" ${isPhantom ? 'contenteditable="false"' : ''} style="flex: 1; min-width: 0; outline: none; ${isPhantom ? 'text-decoration: none;' : ''}">${finalContent}</span>${toggle}${deleteBtn}</li>`;
        };

        // Active items are those that are NOT checked
        const activeItemsToRender = taskBuffer.filter(t => !t.isChecked);
        
        // Completed items are those in the completed set
        const completedItemsToRender = taskBuffer.filter((item, i) => completedRenderSet.has(i));
        const realCompletedCount = completedItemsToRender.filter(item => {
            const originalIndexInTaskBuffer = taskBuffer.indexOf(item);
            return !phantomSet.has(originalIndexInTaskBuffer);
        }).length;

        // Ensure we don't render an empty active section if there are only completed blocks
        if (activeItemsToRender.length === 0 && realCompletedCount > 0) {
            activeItemsToRender.push({ level: 0, isChecked: false, content: '', originalIndex: '', isPlaceholder: true });
        }
        
        if (activeItemsToRender.length > 0) {
            if (listType !== 'task') {
                if (listType) output += '</ul>';
                output += '<ul class="task-list" style="padding-left: 0;">';
                listType = 'task';
            }
            activeItemsToRender.forEach((item, idx) => {
                output += renderItem(item, idx, activeItemsToRender, false);
            });
        }

        if (realCompletedCount > 0 && !hideCompleted) {
            if (listType) { output += '</ul>'; listType = null; }
            output += `<div class="completed-separator" contenteditable="false" style="color: #888; font-size: 0.8em; margin: 10px 0 10px 0; border-top: 1px solid #eee; padding-top: 5px;">${realCompletedCount} Completed Item${realCompletedCount > 1 ? 's' : ''}</div>`;
            output += '<ul class="task-list completed-list" style="padding-left: 0;">';
            listType = 'task';

            completedItemsToRender.forEach((item, idx) => {
                const originalIndexInTaskBuffer = taskBuffer.indexOf(item);
                const isPhantom = phantomSet.has(originalIndexInTaskBuffer);
                output += renderItem(item, idx, completedItemsToRender, isPhantom);
            });
        }
        taskBuffer = [];
    };;

    const bulletBuffer = [];
    const flushBulletBuffer = () => {
        if (bulletBuffer.length === 0) return;
        if (listType !== 'bullet') {
            if (listType) output += '</ul>';
            output += '<ul class="bullet-list" style="padding-left: 0;">';
            listType = 'bullet';
        }
        
        const collapseStack = [];

        const levels = bulletBuffer.map(b => b.level);
        bulletBuffer.forEach((item, idx) => {
            if (totalItemsRendered >= maxItems) return;

            const content = window.processInlineFormatting(item.content);
            const subCount = countSubItems(levels, idx);
            const key = foldKey(htmlToText(content));
            const isCollapsed = subCount > 0 && collapsedLines.has(key);

            while (collapseStack.length > 0 && collapseStack[collapseStack.length - 1].level >= item.level) {
                collapseStack.pop();
            }
            
            const isHidden = collapseStack.some(c => c.isCollapsed);
            
            if (isCollapsed) {
                collapseStack.push({ level: item.level, isCollapsed: true });
            }

            if (isHidden && hideCompleted) { foldedAway++; return; }
            const hiddenClass = isHidden ? 'is-hidden' : '';
            const toggle = subCount > 0 ? foldToggleHtml(isCollapsed, subCount) : '';
            const deleteBtn = hideCompleted ? '' : `<span class="task-delete" contenteditable="false" title="Delete Item">×</span>`;
            const handle = hideCompleted ? '' : `<span class="task-handle" contenteditable="false" title="Drag to reorder" style="flex-shrink: 0; margin-right: 4px;">${gripIcon}</span>`;
            const indentSize = hideCompleted ? 16 : 24;
            totalItemsRendered++;
            output += `<li class="bullet-line ${hiddenClass}" data-indent="${item.level}" data-line-index="${item.originalIndex}"${subCount > 0 ? ` data-fold-key="${escapeKey(key)}"` : ''} style="margin-left: ${item.level * indentSize}px; display: flex; align-items: flex-start;">${handle}<span class="bullet-content" style="flex: 1; min-width: 0;">${content}</span>${toggle}${deleteBtn}</li>`;
        });
        bulletBuffer.length = 0;
    };

    // Close an open list before writing a non-list line, so the line is not nested inside the <ul>
    const closeList = () => {
        if (listType) { output += '</ul>'; listType = null; }
    };

    const consumedLines = new Set();
    lines.forEach((line, index) => {
        if (consumedLines.has(index)) return;
        if (totalItemsRendered >= maxItems) return;

        const taskMatch = line.match(/^(\s*)-\s\[([xX\s]?)\]\s*(.*)/i);
        if (taskMatch) {
            flushBulletBuffer();
            const indentSpaces = taskMatch[1].length;
            const level = Math.floor(indentSpaces / 2);
            const isChecked = (taskMatch[2] || '').toLowerCase() === 'x';
            const content = taskMatch[3];
            taskBuffer.push({ level, isChecked, content, originalIndex: index });
            return;
        }

        const bulletMatch = line.match(/^(\s*)-\s(.*)/i);
        if (bulletMatch) {
            flushTaskBuffer();
            const indentSpaces = bulletMatch[1].length;
            const level = Math.floor(indentSpaces / 2);
            const content = bulletMatch[2];
            bulletBuffer.push({ level, content, originalIndex: index });
            return;
        }

        const previewMatch = line.match(/^>\s*\*\*\[([^\]]+)\]\(([^)]+)\)\*\*(?:\s*(.*))?$/);
        if (previewMatch) {
            flushTaskBuffer();
            flushBulletBuffer();
            closeList();
            const title = previewMatch[1].replace(/"/g, '&quot;');
            const url = /^\s*(javascript|vbscript|data):/i.test(previewMatch[2]) ? '#' : previewMatch[2].replace(/"/g, '&quot;');
            let inlineSnippet = previewMatch[3] || '';

            let nextIdx = index + 1;
            let nextSnippet = '';
            if (lines[nextIdx] && lines[nextIdx].startsWith('>')) {
                nextSnippet = lines[nextIdx].replace(/^>\s*/, '');
                consumedLines.add(nextIdx);
            }
            const snippet = (inlineSnippet ? inlineSnippet + ' ' : '') + nextSnippet;

            const isInternal = url.startsWith('internal://') || /^::[a-z0-9]{4,}$/i.test(url);
            let displayDomain = '';
            if (isInternal) {
                displayDomain = '::' + url.replace('internal://', '').replace(/^::/, '');
            } else {
                try { displayDomain = new URL(url).hostname.replace('www.', ''); } catch (e) { displayDomain = url; }
            }

            const iconSvg = isInternal
                ? `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-slate-500"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`
                : `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-slate-500"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>`;

            output += `<div class="link-preview-card not-prose my-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/90 flex flex-col gap-1 text-xs select-text shadow-sm transition-all hover:border-slate-300 dark:hover:border-slate-600 relative group" data-url="${url}" data-title="${title}" data-snippet="${snippet.replace(/"/g, '&quot;')}"><div class="flex items-center justify-between gap-2"><div class="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200 truncate"><span class="p-1 rounded bg-slate-200/60 dark:bg-slate-700 flex items-center justify-center flex-shrink-0">${iconSvg}</span><a href="${url}" class="${isInternal ? 'internal-link' : ''} text-slate-800 dark:text-slate-200 hover:underline truncate">${title}</a></div><div class="flex items-center gap-1.5"><span class="text-[10px] text-gray-400 font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 flex-shrink-0">${displayDomain}</span><button class="preview-delete-btn p-1 text-gray-400 hover:text-red-500 rounded opacity-0 group-hover:opacity-100 transition-opacity" contenteditable="false" title="Remove preview">×</button></div></div>${snippet ? `<p class="preview-snippet text-gray-500 dark:text-gray-400 mt-1 line-clamp-2 leading-relaxed whitespace-pre-wrap">${window.processInlineFormatting ? window.processInlineFormatting(snippet) : snippet}</p>` : ''}</div>`;
            totalItemsRendered++;
            return;
        }

        const quoteMatch = line.match(/^>\s*(.*)/);
        if (quoteMatch) {
            flushTaskBuffer();
            flushBulletBuffer();
            closeList();
            output += `<blockquote class="border-l-4 border-slate-300 dark:border-slate-600 pl-3 py-1 my-1.5 text-gray-600 dark:text-gray-400 italic"><div>${window.processInlineFormatting(quoteMatch[1]) || '<br>'}</div></blockquote>`;
            totalItemsRendered++;
            return;
        }

        flushTaskBuffer();
        flushBulletBuffer();
        closeList();
        
        const content = line.trim() === '' ? '<br>' : window.processInlineFormatting(line);
        output += `<div>${content}</div>`;
        totalItemsRendered++; // Count plain lines too
    });

    flushTaskBuffer();
    flushBulletBuffer();
    if (listType) output += '</ul>';

    if (showCompletedCount && totalCompletedCount > 0) {
        output += `<div class="text-[10px] text-gray-400 mt-2 font-medium opacity-70">${totalCompletedCount} Completed Item${totalCompletedCount > 1 ? 's' : ''}</div>`;
    }

    if (showMoreDecoration && (totalItemsRendered >= maxItems || lines.length > totalItemsRendered + foldedAway)) {
        output += '<div class="text-gray-400 text-xs mt-1 italic opacity-50" contenteditable="false">... (Click to see more)</div>';
    }

    return output;
};

// --- Things shared from other apps (Android share menu) ---
// The service worker keeps each shared item in this cache until it is in a note.
const SHARE_CACHE = 'keepit-shared-items';

// Android apps usually put a link in the text, often together with the page's title
window.joinSharedText = (text, url) => {
    const parts = [(text || '').trim()];
    if (url && !parts[0].includes(url.trim())) parts.push(url.trim());
    return parts.filter(Boolean).join('\n\n');
};

// Calls onItem({ id, title, content, files }) for each waiting item, oldest first.
// An item is removed only once onItem has finished without an error. The others still get their
// turn, so a picture waiting for a connection does not hold up shared text.
window.takeSharedItems = async (onItem) => {
    if (!('caches' in window) || !(await caches.has(SHARE_CACHE))) return;
    const run = async () => {
        const cache = await caches.open(SHARE_CACHE);
        const infoKeys = (await cache.keys()).filter(req => req.url.endsWith('/info'));
        let failure = null;
        for (const key of infoKeys) try {
            const info = await (await cache.match(key)).json();
            const fileKeys = info.fileNames.map((_, i) => `/shared/${info.id}/${i}`);
            const files = await Promise.all(fileKeys.map(async (fileKey, i) => {
                const blob = await (await cache.match(fileKey)).blob();
                return new File([blob], info.fileNames[i], { type: blob.type });
            }));
            await onItem({ id: info.id, title: info.title, content: window.joinSharedText(info.text, info.url), files });
            await cache.delete(key);
            await Promise.all(fileKeys.map(fileKey => cache.delete(fileKey)));
        } catch (err) { failure = err; }
        if (failure) throw failure;
    };
    // One tab at a time, so an item never becomes two notes
    return navigator.locks ? navigator.locks.request(SHARE_CACHE, run) : run();
};

// --- Reminders ---
// A note keeps the chosen local time in reminder ("2026-12-31T09:00") and the exact moment in
// reminderAt (ms). functions/reminders.js sends it and then empties reminderAt.
window.reminderMs = (reminder) => { const ms = reminder ? new Date(reminder).getTime() : NaN; return Number.isNaN(ms) ? null : ms; };
window.isReminderAhead = (reminder) => (window.reminderMs(reminder) || 0) > Date.now();
window.formatReminder = (reminder) => {
    const date = new Date(reminder), now = new Date();
    return date.toLocaleString([], {
        weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {})
    });
};
// The value a datetime-local field needs
window.toLocalInput = (ms) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

// Each device has to be turned on once before reminders can ring on it
const REMINDER_DEVICE_KEY = 'reminderDevice';
const readReminderDevice = () => { try { return JSON.parse(localStorage.getItem(REMINDER_DEVICE_KEY)); } catch (e) { return null; } };
const deviceDoc = (uid, token) => doc(db, 'artifacts', appId, 'users', uid, 'fcm_tokens', token);
const within = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

const registerReminderDevice = async (uid) => {
    const registration = await within(navigator.serviceWorker.ready, 10000);
    const token = await within(window.getToken(window.messaging, { serviceWorkerRegistration: registration }), 30000);
    if (!token) throw new Error('No push token');
    const known = readReminderDevice();
    if (known?.uid === uid && known.token === token && Date.now() - known.savedAt < 86400000) return;
    await within(setDoc(deviceDoc(uid, token), {
        token,
        deviceType: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
        updatedAt: serverTimestamp()
    }), 15000);
    if (known?.uid === uid && known.token !== token) deleteDoc(deviceDoc(uid, known.token)).catch(console.error);
    localStorage.setItem(REMINDER_DEVICE_KEY, JSON.stringify({ uid, token, savedAt: Date.now() }));
};

window.reminderDevice = {
    // 'on', 'off', 'blocked' (in the browser's or phone's settings) or 'unsupported'
    state: (uid) => {
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !window.messaging) return 'unsupported';
        if (Notification.permission === 'denied') return 'blocked';
        return Notification.permission === 'granted' && readReminderDevice()?.uid === uid ? 'on' : 'off';
    },
    // Call from a tap: browsers only show their permission question then. Returns the new state.
    turnOn: async (uid) => {
        const state = window.reminderDevice.state(uid);
        if (state !== 'off') return state;
        if (await Notification.requestPermission() === 'granted') await registerReminderDevice(uid);
        return window.reminderDevice.state(uid);
    },
    // Push addresses change now and then, so check at every start
    refresh: async (uid) => { if (window.reminderDevice.state(uid) === 'on') await registerReminderDevice(uid); },
    turnOff: async (uid) => {
        const known = readReminderDevice();
        if (known?.uid !== uid) return;
        await within(deleteDoc(deviceDoc(uid, known.token)), 5000);
        localStorage.removeItem(REMINDER_DEVICE_KEY);
    }
};
window.REMINDER_BLOCKED_HELP = "Notifications are blocked for KeepIt. Allow them in this device's settings, then try again.";
