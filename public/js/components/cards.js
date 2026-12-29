const AudioPlayer = ({ src }) => {
    const audioRef = React.useRef(null);
    const [isPlaying, setIsPlaying] = React.useState(false);

    const togglePlay = (e) => {
        e.stopPropagation();
        if (isPlaying) {
            audioRef.current.pause();
        } else {
            audioRef.current.play();
        }
        setIsPlaying(!isPlaying);
    };

    return (
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-700 rounded-full px-3 py-1.5 max-w-fit">
            <button onClick={togglePlay} className="text-gray-600 dark:text-gray-300 hover:text-slate-500">
                {isPlaying ? <span className="text-xs font-bold">||</span> : <Icons.Play size={14} />}
            </button>
            <span className="text-xs text-gray-500 dark:text-gray-400">Audio Note</span>
            <audio ref={audioRef} src={src} onEnded={() => setIsPlaying(false)} className="hidden" />
        </div>
    );
};

// Drawn on top of the page: a card cuts off anything that reaches past its edges
const CardShareMenu = ({ anchorRef, items, note, onClose }) => {
    const menuRef = React.useRef(null);
    const [pos, setPos] = React.useState(null);

    React.useLayoutEffect(() => {
        const button = anchorRef.current.getBoundingClientRect(), menu = menuRef.current;
        const fit = (value, size, room) => Math.max(8, Math.min(value, room - size - 8));
        const above = button.top - menu.offsetHeight - 8;
        setPos({
            left: fit(button.right - menu.offsetWidth, menu.offsetWidth, window.innerWidth),
            top: fit(above >= 8 ? above : button.bottom + 8, menu.offsetHeight, window.innerHeight)
        });
    }, []);

    React.useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', onClose);
        return () => { document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onClose); };
    }, []);

    // React passes events on to the card, which would open the note or start a swipe
    const stop = (e) => e.stopPropagation();
    return ReactDOM.createPortal(
        <div className="fixed inset-0 z-[60]" onClick={(e) => { stop(e); onClose(); }} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onTouchCancel={stop}>
            <div ref={menuRef} role="menu" aria-label="Share note" onClick={stop} style={pos || { visibility: 'hidden' }} className="absolute w-52 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-100 dark:border-gray-700 py-1">
                {items.map(([ItemIcon, label, action]) => (
                    <button key={label} role="menuitem" onClick={() => { onClose(); action(note); }} className="w-full min-h-[44px] sm:min-h-0 text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-2"><ItemIcon size={14} /> {label}</button>
                ))}
            </div>
        </div>,
        document.body
    );
};

const NoteCard = React.memo(({ note, onEdit, onDelete, onCopy, onPin, onOpenShare, onEmail, onSMS, onDoc, onDriveSave, onAddTag, onColorChange, onToggleCheck, onToggleMarkdownCheck, onDeleteCheckItem, isLocked, onUnlockRequest, onArchive, isArchived, onRestore, onReorder, isCollapsed, onShowLinks, onInternalLinkClick, allNotes, isActive, isAlarming, onDismissAlarm, saturation = 1, cardBrightness = 1, borderBrightness = 1, matchHeight = true, checklistPadding = 0, bulletPadding = 0, collapsedLines = new Set(), onToggleSection, previewLineLimit = 2, globalPreviewLineLimit = 0, setToast }) => {
    const [isDragOver, setIsDragOver] = React.useState(false);
    const [showColorPicker, setShowColorPicker] = React.useState(false);
    const [showShareMenu, setShowShareMenu] = React.useState(false);
    const shareButtonRef = React.useRef(null);
    const colorTheme = NOTE_COLORS[note.color] || NOTE_COLORS.default;

    // Kept between renders: rebuilding the text mid-swipe removes the element under the finger, which ends the swipe
    const previewHtml = React.useMemo(
        () => isLocked || isCollapsed ? '' : window.parseMarkdown(note.content || '', collapsedLines, true, 20, true, true),
        [note.content, isLocked, isCollapsed, [...collapsedLines].join()]
    );

    const [swipeOffset, setSwipeOffset] = React.useState(0);
    const swipeRef = React.useRef(null); // { x, y, sideways, offset } while a finger is on the card

    const handleTouchStart = (e) => {
        if (e.touches.length > 1) return cancelSwipe();
        swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, sideways: null, offset: 0 };
    };
    const handleTouchMove = (e) => {
        const swipe = swipeRef.current;
        if (!swipe) return;
        const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y;
        if (swipe.sideways === null) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
            swipe.sideways = Math.abs(dx) > Math.abs(dy) * 1.5;
        }
        if (!swipe.sideways) return;
        swipe.offset = Math.max(-150, Math.min(150, dx));
        setSwipeOffset(swipe.offset);
    };
    // The browser cancels a touch when it takes it over, e.g. to scroll or to drag the card
    const cancelSwipe = () => { swipeRef.current = null; setSwipeOffset(0); };
    const handleTouchEnd = () => {
        const offset = swipeRef.current?.offset || 0;
        cancelSwipe();
        if (offset > 100) { onDelete(note.id); window.vibrate && window.vibrate(50); }
        else if (offset < -100) { onArchive(note); window.vibrate && window.vibrate(50); }
    };

    const handleDragStart = (e) => {
        e.dataTransfer.setData("application/json", JSON.stringify({ type: 'NOTE', id: note.id, tags: note.tags }));
        window.vibrate && window.vibrate(20);
    };

    const handleDrop = (e) => {
        e.preventDefault(); setIsDragOver(false);
        try {
            const data = JSON.parse(e.dataTransfer.getData("application/json"));
            if (data.type === 'TAG' || data.type === 'TAG_REPARENT') { onAddTag(note.id, data.label); window.vibrate && window.vibrate(20); }
            else if (data.type === 'NOTE' && data.id !== note.id) { onReorder(data.id, note.id); window.vibrate && window.vibrate(20); }
        } catch (err) { console.error(err); }
    };

    const handleContentClick = (e) => {
        const toggleEl = e.target.closest('.list-toggle');
        if (toggleEl) {
            e.stopPropagation(); e.preventDefault();
            const li = toggleEl.closest('li');
            if (li && onToggleSection) onToggleSection(note.id, li.getAttribute('data-fold-key'));
            return;
        }
        if (e.target.classList.contains('task-checkbox')) {
            e.stopPropagation(); e.preventDefault();
            const li = e.target.closest('.task-line');
            if (li && onToggleMarkdownCheck) onToggleMarkdownCheck(note.id, parseInt(li.getAttribute('data-line-index')));
            return;
        }
        if (e.target.classList.contains('task-delete')) {
            e.stopPropagation(); e.preventDefault();
            const li = e.target.closest('.task-line');
            if (li && onDeleteCheckItem) onDeleteCheckItem(note.id, parseInt(li.getAttribute('data-line-index')));
            return;
        }
        const linkedId = window.noteLinkId(e.target.closest('a')?.getAttribute('href'));
        if (linkedId) { e.preventDefault(); e.stopPropagation(); onInternalLinkClick(linkedId); }
    };
    
    const isTrashed = note.isTrashed;
    let daysRemaining = null;
    if (isTrashed && note.trashedAt) {
        const trashedDate = note.trashedAt.seconds ? new Date(note.trashedAt.seconds * 1000) : new Date();
        const purgeDate = new Date(trashedDate);
        purgeDate.setDate(trashedDate.getDate() + 30);
        const now = new Date();
        const diffTime = purgeDate - now;
        daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    if (isLocked) return (
        <div onClick={onUnlockRequest} className="group relative rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-850 shadow-sm cursor-pointer h-48 flex flex-col items-center justify-center text-center p-4 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <Icons.Lock size={24} className="text-gray-400 mb-2" />
            <h3 className="font-semibold text-gray-500 dark:text-gray-400">Locked Note</h3>
        </div>
    );

    return (
        <div data-note={note.color || 'default'} data-on={isActive || undefined} className="k-card note-card-container relative h-full bg-gray-100 dark:bg-gray-800 rounded-xl">
            {swipeOffset > 0 && <div className="swipe-action-bg swipe-action-right opacity-50"><Icons.Trash size={20} /> Trash</div>}
            {swipeOffset < 0 && <div className="swipe-action-bg swipe-action-left opacity-50 ml-auto">{note.isArchived ? <Icons.Unarchive size={20} /> : <Icons.Archive size={20} />} {note.isArchived ? 'Unarchive' : 'Archive'}</div>}
            <div 
                onClick={() => onEdit(note)} draggable="true" onDragStart={handleDragStart} onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }} onDragLeave={() => setIsDragOver(false)} onDrop={handleDrop} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} onTouchCancel={cancelSwipe}
                className={`k-card-face group relative rounded-xl border-2 shadow-sm hover:shadow-md transition-all cursor-pointer overflow-hidden flex flex-col ${matchHeight ? 'h-full' : ''} ${isDragOver ? 'border-slate-500 bg-slate-50' : 'border-transparent'} ${isAlarming ? 'animate-jiggle ring-4 ring-red-500 z-50' : ''}`}
                style={{ transform: `translateX(${swipeOffset}px)` }}
            >
                <div className={`k-note-bg absolute inset-0 ${colorTheme.bg}`} style={{ filter: `saturate(${saturation}) brightness(${cardBrightness})` }} />
                <div className={`k-note-line absolute inset-0 rounded-xl border-2 pointer-events-none z-20 ${colorTheme.border}`} style={{ filter: `brightness(${borderBrightness})` }} />
                
                {/* Top Action Icons */}
                <div className="absolute top-2 right-2 flex gap-1 z-20 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                    <button 
                        onClick={(e) => { e.stopPropagation(); onPin(note); }}
                        className={`p-1.5 rounded-full transition-colors ${note.isPinned ? 'text-slate-600 bg-slate-100/50 dark:bg-slate-900/50' : 'text-gray-400 hover:bg-black/5 dark:hover:bg-white/10'}`}
                        title={note.isPinned ? "Unpin" : "Pin"}
                    >
                        {note.isPinned ? <Icons.PinFilled size={16} /> : <Icons.Pin size={16} />}
                    </button>
                </div>

                <div className="k-card-body p-6 flex-1 relative z-10 overflow-y-auto custom-scrollbar" onClick={handleContentClick}>
                    {isTrashed && daysRemaining !== null && (
                        <div className={`mb-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${daysRemaining <= 7 ? 'text-red-500 animate-pulse' : 'text-orange-500'}`}>
                            <Icons.AlertTriangle size={12} />
                            Purging in {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'}
                        </div>
                    )}
                    {note.title && <h3 className="k-card-title font-semibold text-gray-900 dark:text-white mb-2 line-clamp-2 text-xl pr-8">{note.title}</h3>}
                    {!isCollapsed && (
                        <div 
                            className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-300 whitespace-pre-wrap text-base leading-snug note-preview-content" 
                            style={{
                                '--checklist-padding': `${checklistPadding}px`, 
                                '--bullet-padding': `${bulletPadding}px`,
                                '--preview-line-limit': previewLineLimit || 2,
                                ...(globalPreviewLineLimit > 0 ? {
                                    display: '-webkit-box',
                                    WebkitLineClamp: globalPreviewLineLimit,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                    wordBreak: 'break-word'
                                } : {})
                            }} 
                            dangerouslySetInnerHTML={{ __html: previewHtml }} 
                        />
                    )}
                </div>
                <div className="k-card-foot px-5 pb-3 flex justify-between items-end relative z-10">
                    <div className="flex flex-wrap gap-2 flex-1">{window.isReminderAhead(note.reminder) && <span className="k-chip k-reminder inline-flex items-center gap-1 text-xs bg-black/5 dark:bg-white/5 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded-md border border-gray-200 dark:border-gray-600"><Icons.Bell size={12} />{window.formatReminder(note.reminder)}</span>}{note.tags?.slice(0, 3).map(tag => <span key={tag} className="k-chip text-xs bg-black/5 dark:bg-white/5 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded-md border border-gray-200 dark:border-gray-600">#{tag}</span>)}</div>
                    {note.shortId && <div onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(`::${note.shortId}`); if(setToast) setToast({ message: 'ID copied!', type: 'success' }); }} className="text-[10px] font-mono text-gray-400 hover:text-slate-500 cursor-pointer ml-2 k-id">::{note.shortId}</div>}
                </div>

                {/* Bottom Toolbar */}
                <div className={`k-card-bar bg-black/5 dark:bg-black/20 px-3 py-2 border-t border-black/5 dark:border-white/5 flex justify-between items-center opacity-100 ${showShareMenu ? '' : 'sm:opacity-0 group-hover:opacity-100'} transition-opacity relative z-10`}>
                    <span className="text-[10px] text-gray-400 w-16 truncate">{note.updatedAt?.seconds ? new Date(note.updatedAt.seconds * 1000).toLocaleDateString() : 'Just now'}</span>
                    <div className="flex gap-1 items-center relative flex-wrap justify-end">
                        {isTrashed ? (
                            <button onClick={(e) => { e.stopPropagation(); onRestore(note); }} className="p-1.5 text-slate-500 hover:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-900/30 rounded-full transition-colors flex items-center gap-1" title="Restore Note">
                                <Icons.RotateCcw size={14} />
                                <span className="text-[10px] font-bold">Restore</span>
                            </button>
                        ) : (
                            <button onClick={(e) => { e.stopPropagation(); onArchive(note); }} className="p-1.5 text-gray-400 hover:text-slate-600 dark:hover:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-colors" title={isArchived ? "Unarchive" : "Archive"}>{isArchived ? <Icons.Unarchive size={14} /> : <Icons.Archive size={14} />}</button>
                        )}
                        <div className="relative">
                            <button onClick={(e) => { e.stopPropagation(); setShowColorPicker(!showColorPicker); setShowShareMenu(false); }} className="p-1.5 text-gray-400 hover:text-slate-600 dark:hover:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-colors" title="Change Color"><Icons.Palette size={14} /></button>
                            {showColorPicker && ( <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50" onClick={(e) => e.stopPropagation()}><ColorPicker selectedColor={note.color} onSelect={(c) => { onColorChange(note.id, c); setShowColorPicker(false); }} /></div> )}
                        </div>
                        <div className="relative">
                            <button ref={shareButtonRef} aria-haspopup="menu" aria-expanded={showShareMenu} onClick={(e) => { e.stopPropagation(); setShowShareMenu(!showShareMenu); setShowColorPicker(false); }} className={`p-1.5 rounded-full transition-colors ${showShareMenu ? 'text-purple-600 bg-black/5 dark:bg-white/10' : 'text-gray-400 hover:text-purple-600 hover:bg-black/5 dark:hover:bg-white/10'}`} title="Share Options"><Icons.Share size={14} /></button>
                            {showShareMenu && <CardShareMenu anchorRef={shareButtonRef} onClose={() => setShowShareMenu(false)} items={[
                                // Only the owner can share a note with others (_path marks someone else's note)
                                !note._path && [Icons.UserPlus, 'Share with User', onOpenShare],
                                [Icons.Mail, 'Send via Email', onEmail],
                                [Icons.Message, 'Send via SMS', onSMS],
                                [Icons.Doc, 'Download for Docs', onDoc],
                                [Icons.Upload, 'Save to Drive', onDriveSave]
                            ].filter(Boolean)} note={note} />}
                        </div>
                        <button onClick={(e) => { e.stopPropagation(); onDelete(note.id); }} className={`p-1.5 transition-colors rounded-full ${isTrashed ? 'text-red-600 bg-red-50 dark:bg-red-900/30 hover:bg-red-100' : 'text-gray-400 hover:text-red-600 hover:bg-black/5 dark:hover:bg-white/10'}`} title={isTrashed ? "Delete Forever" : "Trash"}>
                            {isTrashed ? <Icons.Trash2 size={14} /> : <Icons.Trash size={14} />}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}, (prev, next) => {
    // Custom comparison for React.memo
    if (prev.isCollapsed !== next.isCollapsed) return false;
    if (prev.isLocked !== next.isLocked) return false;
    if (prev.isActive !== next.isActive) return false;
    if (prev.isAlarming !== next.isAlarming) return false;
    if (prev.saturation !== next.saturation) return false;
    if (prev.cardBrightness !== next.cardBrightness) return false;
    if (prev.borderBrightness !== next.borderBrightness) return false;
    if (prev.previewLineLimit !== next.previewLineLimit) return false;
    if (prev.globalPreviewLineLimit !== next.globalPreviewLineLimit) return false;
    if (prev.checklistPadding !== next.checklistPadding) return false;
    if (prev.bulletPadding !== next.bulletPadding) return false;
    if ([...prev.collapsedLines].join() !== [...next.collapsedLines].join()) return false;
    
    // Note content changes
    if (prev.note.id !== next.note.id) return false;
    if (prev.note.updatedAt?.seconds !== next.note.updatedAt?.seconds) return false;
    if (prev.note.title !== next.note.title) return false;
    if (prev.note.content !== next.note.content) return false;
    if (prev.note.isPinned !== next.note.isPinned) return false;
    if (prev.note.isTrashed !== next.note.isTrashed) return false;
    if (prev.note.isArchived !== next.note.isArchived) return false;
    if (prev.note.color !== next.note.color) return false;
    if (prev.note.reminder !== next.note.reminder) return false;
    if (prev.note.notebook !== next.note.notebook) return false;
    if (JSON.stringify(prev.note.tags) !== JSON.stringify(next.note.tags)) return false;
    
    return true;
});

// A pile of notes that carry a tag or one of its sub-tags. Dropping a note on it adds the tag.
const StackCard = ({ tag, count, isLocked, onClick, onDropNote }) => {
    const [isDragOver, setIsDragOver] = React.useState(false);
    const handleDrop = (e) => {
        e.preventDefault(); setIsDragOver(false);
        try {
            const data = JSON.parse(e.dataTransfer.getData("application/json"));
            if (data.type === 'NOTE') onDropNote(data.id, tag);
        } catch (err) { console.error(err); }
    };
    const sheet = 'absolute rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm';
    return (
        <button onClick={onClick} onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }} onDragLeave={() => setIsDragOver(false)} onDrop={handleDrop}
            className={`k-stack relative block w-full h-36 text-left transition-transform duration-200 ${isDragOver ? 'scale-105' : 'hover:-translate-y-0.5'}`}>
            <span className={`k-stack-under ${sheet} inset-0 left-2 top-2`} />
            <span className={`k-stack-under ${sheet} inset-1`} />
            <span className={`k-stack-face ${sheet} inset-0 right-2 bottom-2 flex flex-col items-center justify-center gap-1.5 p-3 ${isDragOver ? 'ring-2 ring-slate-500' : ''}`}>
                <span className="k-stack-icon text-slate-500 dark:text-slate-400">{isLocked ? <Icons.Lock size={20} /> : <Icons.Layers size={20} />}</span>
                <span className="k-stack-name font-semibold text-gray-800 dark:text-gray-100 truncate max-w-full">#{tag}</span>
                <span className="k-stack-count text-xs text-gray-500 dark:text-gray-400">{count === 1 ? '1 note' : `${count} notes`}</span>
            </span>
        </button>
    );
};

const VirtualNoteCard = (props) => {
    const isMobile = window.innerWidth < 768;
    const { selection } = props; // Set while notes are being picked: { ids, toggle }
    const isPicked = !!selection?.ids.has(props.note.id);
    
    // 1. Initial Height Estimation
    const estimateHeight = () => {
        if (props.matchHeight) return '100%';
        let contentLines = (props.note.content || '').split('\n').length;
        if (props.globalPreviewLineLimit > 0) {
            contentLines = Math.min(contentLines, props.globalPreviewLineLimit);
        } else {
            contentLines = Math.min(contentLines, props.previewLineLimit || 2);
        }
        const titleHeight = props.note.title ? 40 : 0;
        const baseHeight = 160; // Padding + Toolbar + Tags
        const contentHeight = contentLines * 24;
        return `${baseHeight + titleHeight + contentHeight}px`;
    };

    const [isVisible, setIsVisible] = React.useState(false);
    const [height, setHeight] = React.useState(estimateHeight);
    const containerRef = React.useRef(null);
    const hasBeenSeen = React.useRef(false);

    React.useEffect(() => {
        if (!containerRef.current) return;

        // 2. Intersection Observer with Mobile Tuning
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                    hasBeenSeen.current = true;
                } else {
                    if (hasBeenSeen.current) {
                        setIsVisible(false);
                        if (entry.boundingClientRect.height > 0) {
                            setHeight(`${entry.boundingClientRect.height}px`);
                        }
                    }
                }
            },
            { 
                rootMargin: isMobile ? '1200px 0px' : '800px 0px', 
                threshold: 0 
            }
        );

        observer.observe(containerRef.current);
        
        // 3. Resize Observer for dynamic content changes
        let resizeObserver;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver((entries) => {
                const entry = entries[0];
                if (entry && entry.contentRect.height > 0 && isVisible) {
                    setHeight(`${entry.contentRect.height}px`);
                }
            });
            resizeObserver.observe(containerRef.current);
        }

        return () => {
            observer.disconnect();
            if (resizeObserver) resizeObserver.disconnect();
        };
    }, [isVisible, isMobile]);

    const placeholderStyle = {
        minHeight: isVisible ? 'auto' : height,
        height: isVisible ? 'auto' : (props.matchHeight ? '100%' : height)
    };

    return (
        <div 
            ref={containerRef} 
            style={placeholderStyle}
            className={`w-full relative ${!isVisible ? 'bg-gray-100/30 dark:bg-gray-800/30 rounded-xl border border-dashed border-gray-200 dark:border-gray-700' : ''}`}
        >
            {isVisible ? (
                <div inert={selection ? '' : undefined}><NoteCard {...props} /></div>
            ) : (
                <div className="p-6 opacity-20 pointer-events-none">
                    {props.note.title && <div className="h-6 bg-gray-300 dark:bg-gray-600 rounded w-3/4 mb-4"></div>}
                    <div className="space-y-2">
                        <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
                        <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-5/6"></div>
                    </div>
                </div>
            )}
            {/* While picking, this covers the card, so a tap picks the note and nothing on it can be pressed or swiped */}
            {selection && (
                <button role="checkbox" aria-checked={isPicked} aria-label={props.isLocked ? 'Locked note' : `Select ${props.note.title || 'untitled note'}`} onClick={() => selection.toggle(props.note)}
                    className={`k-pick absolute inset-0 z-30 rounded-xl ${isPicked ? 'ring-4 ring-inset ring-slate-600 dark:ring-slate-300 bg-slate-500/20' : ''}`}>
                    {!props.isLocked && <span className={`k-pick-mark absolute top-2 right-2 w-7 h-7 rounded-full border-2 flex items-center justify-center ${isPicked ? 'bg-slate-700 border-slate-700 text-white dark:bg-slate-200 dark:border-slate-200 dark:text-slate-900' : 'bg-white dark:bg-gray-800 border-gray-400 dark:border-gray-400'}`}>{isPicked && <Icons.Check size={16} />}</span>}
                </button>
            )}
        </div>
    );
};

window.AudioPlayer = AudioPlayer;
window.NoteCard = NoteCard;
window.StackCard = StackCard;
window.VirtualNoteCard = VirtualNoteCard;