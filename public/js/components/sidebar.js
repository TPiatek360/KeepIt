const SidebarItem = ({ tag, parentTag, relationshipType, isPinned, isSelected, isLocked, isExcluded, onClick, onTogglePin, onToggleLock, onToggleExclude, onNoteDrop, depth = 0, onMoveTag, onCreateChild, onAddParent, hasChildren, isCollapsed, onToggleCollapse, openMenu, setOpenMenu }) => {
    const [isDragOver, setIsDragOver] = React.useState(false);

    // A finger cannot hover, so tapping a tag opens its options in a line below it. A mouse click still filters at once.
    const menuId = React.useId(); // The same tag can be listed more than once (Recent, Favorite, the tree)
    const isMenuOpen = openMenu === menuId;
    const pointerType = React.useRef('mouse');
    const menuRef = React.useRef(null);
    React.useEffect(() => { if (isMenuOpen) menuRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [isMenuOpen]);
    const handleTap = () => {
        if (pointerType.current === 'mouse') onClick(tag);
        else setOpenMenu(isMenuOpen ? null : menuId);
    };
    const closeAnd = (action) => () => { setOpenMenu(null); action(tag); };
    const menuOptions = [
        { label: isSelected ? 'Clear' : 'Notes', name: isSelected ? `Stop showing only #${tag}` : `Show notes in #${tag}`, icon: isSelected ? Icons.X : Icons.Search, run: closeAnd(onClick) },
        { label: isExcluded ? 'Unhide' : 'Hide', name: `${isExcluded ? 'Unhide' : 'Hide'} #${tag}`, icon: isExcluded ? Icons.EyeOff : Icons.Eye, on: isExcluded && 'text-red-500', run: () => onToggleExclude(tag) },
        { label: isPinned ? 'Unpin' : 'Pin', name: `${isPinned ? 'Unpin' : 'Pin'} #${tag}`, icon: isPinned ? Icons.StarFilled : Icons.Star, on: isPinned && 'text-yellow-500', run: () => onTogglePin(tag) },
        { label: isLocked ? 'Unlock' : 'Lock', name: `${isLocked ? 'Unlock' : 'Lock'} #${tag}`, icon: isLocked ? Icons.Lock : Icons.Unlock, on: isLocked && 'text-red-500', run: () => onToggleLock(tag) },
        { label: 'Child', name: `Add a child tag to #${tag}`, icon: Icons.Plus, run: closeAnd(onCreateChild) },
        { label: 'Parent', name: `Add a parent tag to #${tag}`, icon: Icons.Link, run: closeAnd(onAddParent) }
    ];

    const handleDragStart = (e) => {
        e.stopPropagation();
        // Allow dragging for both reparenting and dropping onto notes
        e.dataTransfer.setData("application/json", JSON.stringify({ type: 'TAG_REPARENT', label: tag, fromParent: parentTag }));
        e.dataTransfer.effectAllowed = "copyMove";
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation(); // Critical: Stop bubbling to parent tags
        setIsDragOver(false);
        try {
            const data = JSON.parse(e.dataTransfer.getData("application/json"));
            if (data.type === 'NOTE') {
                onNoteDrop(data.id, data.tags, tag);
            } else if (data.type === 'TAG_REPARENT') {
                // Prevent dropping on self
                if (data.label !== tag && onMoveTag) {
                    // Always ADD parent (Graph behavior) per user request
                    const isAdding = true; 
                    // TODO: Prompt for relationship type here if desired
                    onMoveTag(data.label, tag, isAdding, null, 'parent'); 
                }
            }
        } catch (err) { console.error(err); }
    };

    return (
        <>
            <div
                onPointerDown={(e) => { pointerType.current = e.pointerType; }}
                onClick={(e) => { if (!e.target.closest('button')) handleTap(); }} // Only trigger tag selection if not clicking a button/icon
                draggable="true"
                onDragStart={handleDragStart}
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                data-depth={Math.min(depth, 3)} data-on={isSelected || undefined} aria-expanded={isMenuOpen || undefined}
                className={`k-tag group relative flex items-center px-3 py-2 rounded-lg text-sm transition-all cursor-pointer mb-1 ${
                    isSelected 
                    ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 font-medium' 
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                } ${isDragOver ? 'sidebar-drag-over ring-2 ring-slate-300' : ''}`}
                style={{ marginLeft: `${depth * 12}px` }}
            >
                <div className="flex items-center gap-1 overflow-hidden flex-1 min-w-0">
                    {hasChildren ? (
                        <button 
                            onClick={(e) => { e.stopPropagation(); onToggleCollapse(tag); }}
                            aria-expanded={!isCollapsed} aria-label={isCollapsed ? 'Show sub-tags' : 'Hide sub-tags'}
                            className="k-tag-fold p-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors rounded-sm"
                        >
                            {isCollapsed ? <Icons.ChevronRight size={14} /> : <Icons.ChevronDown size={14} />}
                        </button>
                    ) : (
                        <div className="w-5"></div> /* Spacer for alignment */
                    )}
                    {relationshipType && relationshipType !== 'parent' && (
                        <span className="text-[9px] text-gray-400 dark:text-gray-500 uppercase tracking-tighter border border-gray-200 dark:border-gray-700 px-1 rounded mr-1">
                            {relationshipType}
                        </span>
                    )}
                    {isLocked ? <Icons.Lock size={14} className="text-red-400 shrink-0" /> : <Icons.Tag size={14} className={`k-tag-icon shrink-0 ${isSelected ? "text-slate-500" : (isExcluded ? "text-red-400 opacity-50" : "text-gray-400")}`} />}
                    <span className={`truncate ${isExcluded ? 'line-through opacity-50' : ''}`}><span className="k-hash">#</span>{tag}</span>
                </div>
                <div className="k-tag-tools absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity bg-gradient-to-l from-white via-white to-transparent dark:from-gray-850 dark:via-gray-850 pl-4 py-1">
                    <button 
                        onClick={(e) => { e.stopPropagation(); onToggleExclude(tag); }}
                        className={`p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 ${isExcluded ? 'text-red-500' : 'text-gray-300 dark:text-gray-500'}`}
                        title={isExcluded ? "Show Tag" : "Hide Tag"}
                    >
                        {isExcluded ? <Icons.EyeOff size={12} /> : <Icons.Eye size={12} />}
                    </button>
                    <button 
                        onClick={(e) => { e.stopPropagation(); onCreateChild(tag); }}
                        className="p-1 rounded-full text-gray-300 dark:text-gray-500 hover:text-green-500 hover:bg-green-50 dark:hover:bg-green-900/30"
                        title="Add Child Tag"
                    >
                        <Icons.Plus size={12} />
                    </button>
                    <button 
                        onClick={(e) => { e.stopPropagation(); onAddParent(tag); }}
                        className="p-1 rounded-full text-gray-300 dark:text-gray-500 hover:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        title="Add Parent Tag"
                    >
                        <Icons.Link size={12} />
                    </button>
                    <button 
                        onClick={(e) => { e.stopPropagation(); onToggleLock(tag); }}
                        className={`p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 ${isLocked ? 'text-red-500' : 'text-gray-300 dark:text-gray-500'}`}
                        title={isLocked ? "Unlock Tag" : "Lock Tag"}
                    >
                        {isLocked ? <Icons.Lock size={12} /> : <Icons.Unlock size={12} />}
                    </button>
                    <button 
                        onClick={(e) => { e.stopPropagation(); onTogglePin(tag); }}
                        className={`p-1 rounded-full ${isPinned ? 'text-yellow-500' : 'text-gray-300 dark:text-gray-500 hover:text-yellow-500'}`}
                    >
                        {isPinned ? <Icons.StarFilled size={12} /> : <Icons.Star size={12} />}
                    </button>
                </div>
            </div>
            {isMenuOpen && (
                <div ref={menuRef} role="group" aria-label={`Options for #${tag}`} className="k-tag-menu flex mb-1 rounded-lg bg-gray-100 dark:bg-gray-800">
                    {menuOptions.map(({ label, name, icon: Icon, on, run }) => (
                        <button key={name} onClick={run} aria-label={name} className="flex-1 min-w-0 h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-gray-600 dark:text-gray-300 active:bg-gray-200 dark:active:bg-gray-700">
                            <span className={on || ''}><Icon size={18} /></span>
                            <span className="text-[10px] leading-none">{label}</span>
                        </button>
                    ))}
                </div>
            )}
        </>
    );
};

window.SidebarItem = SidebarItem;