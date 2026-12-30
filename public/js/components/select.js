// Picking several notes and acting on them together. "pickable" is every note on screen that may be picked;
// locked notes are never in it. Each action is one step that Undo takes back.

const countNotes = (n) => n === 1 ? '1 note' : `${n} notes`;

const usePickedNotes = (pickable) => {
    const { selectedNoteIds } = window.useUI();
    // A note can be listed twice, once under each of its tags
    return Array.from(new Map(pickable.filter(n => selectedNoteIds.has(n.id)).map(n => [n.id, n])).values());
};

const SelectHeader = ({ pickable }) => {
    const { stopSelecting, setSelectedNoteIds } = window.useUI();
    const picked = usePickedNotes(pickable);
    const allPicked = pickable.length > 0 && pickable.every(n => picked.some(p => p.id === n.id));
    return (
        <header className="k-head bg-white/80 dark:bg-gray-850/80 border-b border-gray-200 dark:border-gray-700 h-16 shrink-0 flex items-center gap-2 px-2 sm:px-4 z-20">
            <button onClick={stopSelecting} aria-label="Stop selecting" className="k-icon-btn w-11 h-11 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"><Icons.X size={20} /></button>
            <span role="status" className="k-select-count flex-1 font-semibold text-gray-800 dark:text-gray-100">{picked.length === 0 ? 'Tap notes to select' : `${picked.length} selected`}</span>
            <button onClick={() => setSelectedNoteIds(new Set(allPicked ? [] : pickable.map(n => n.id)))} disabled={pickable.length === 0} className="k-view-btn min-h-[44px] px-3 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg disabled:opacity-40">{allPicked ? 'Select none' : 'Select all'}</button>
        </header>
    );
};

const PickTagModal = ({ picked, onClose, onPick }) => {
    const { knownTags, lockedTags } = window.useSettings();
    const [query, setQuery] = React.useState('');
    window.useBackToClose(true, onClose);
    const typed = query.trim().replace(/^#+/, '').toLowerCase();
    const howMany = (tag) => picked.filter(n => n.tags?.includes(tag)).length;
    const tags = [...new Set([...knownTags, ...picked.flatMap(n => n.tags || [])])]
        .filter(t => t.toLowerCase().includes(typed))
        .sort((a, b) => (howMany(b) > 0) - (howMany(a) > 0) || a.localeCompare(b));
    const isNew = typed && !tags.some(t => t.toLowerCase() === typed);
    const row = 'w-full min-h-[44px] px-3 flex items-center gap-2 text-left text-sm rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700';
    const submit = (e) => {
        e.preventDefault();
        if (!typed) return;
        const existing = tags.find(t => t.toLowerCase() === typed) || typed;
        if (howMany(existing) < picked.length) onPick(existing, true); // Typing a tag only ever adds it
        else onClose();
    };
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-backdrop" onClick={onClose} />
            <form onSubmit={submit} role="dialog" aria-label="Tags" className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm max-h-full flex flex-col animate-modal-entry p-4">
                <div className="flex items-center justify-between mb-2">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white pl-1">Tag {countNotes(picked.length)}</h3>
                    <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -mr-2 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"><Icons.X size={20} /></button>
                </div>
                {/* On a touchscreen the keyboard would cover the list, so it waits for a tap */}
                <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus={window.matchMedia('(hover: hover)').matches} placeholder="Find or create a tag" aria-label="Find or create a tag" className="w-full px-3 h-11 mb-2 shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white text-base outline-none focus:ring-2 focus:ring-slate-500" />
                <div className="overflow-y-auto custom-scrollbar max-h-72 min-h-0">
                    {isNew && <button type="submit" className={row}><Icons.Plus size={16} /> Create #{typed}</button>}
                    {tags.map(tag => {
                        const n = howMany(tag), onAll = n === picked.length;
                        return (
                            <button key={tag} type="button" onClick={() => onPick(tag, !onAll)} aria-label={onAll ? `Remove #${tag}` : `Add #${tag}`} className={row}>
                                <Icons.Tag size={16} className="shrink-0 text-gray-400" />
                                <span className="flex-1 truncate">#{tag}</span>
                                {lockedTags.includes(tag) && <Icons.Lock size={14} className="shrink-0 text-red-400" />}
                                {n > 0 && <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{onAll ? 'Remove' : `On ${n} of ${picked.length}`}</span>}
                            </button>
                        );
                    })}
                </div>
            </form>
        </div>
    );
};

const SelectBar = ({ pickable }) => {
    const { currentView, stopSelecting, setConfirmModal, setToast } = window.useUI();
    const { changeNotes, deleteNotesForever } = window.useNotes();
    const [open, setOpen] = React.useState(null); // 'tag', 'color' or 'move'
    const { isOn: hasNotebooks, notebookOf } = window.useNotebooks();
    const moveToNotebook = window.useMoveToNotebook();
    const picked = usePickedNotes(pickable);
    const ids = picked.map(n => n.id);
    const none = picked.length === 0;
    React.useEffect(() => { if (none) setOpen(null); }, [none]);

    const apply = (changeFor, describe) => {
        setOpen(null);
        stopSelecting();
        changeNotes(ids, changeFor, (count) => describe(countNotes(count)));
    };
    const setTag = (tag, isAdding) => apply(
        (n) => !!n.tags?.includes(tag) === isAdding ? null : { tags: isAdding ? [...(n.tags || []), tag] : n.tags.filter(t => t !== tag) },
        (notes) => isAdding ? `#${tag} added to ${notes}` : `#${tag} removed from ${notes}`
    );
    const setColor = (color) => apply((n) => (n.color || 'default') === color ? null : { color }, (notes) => `Color changed on ${notes}`);
    const setPinned = (isPinned) => apply((n) => !!n.isPinned === isPinned ? null : { isPinned }, (notes) => `${notes} ${isPinned ? 'pinned' : 'unpinned'}`);
    const setArchived = (isArchived) => apply((n) => !!n.isArchived === isArchived ? null : { isArchived, isTrashed: false }, (notes) => isArchived ? `${notes} archived` : `${notes} taken out of the archive`);
    const trash = () => apply(() => ({ isTrashed: true, trashedAt: window.serverTimestamp() }), (notes) => `${notes} moved to trash`);
    const restore = () => apply(() => ({ isTrashed: false, isArchived: false, trashedAt: null }), (notes) => `${notes} restored`);
    const deleteForever = () => setConfirmModal({
        isOpen: true, title: `Delete ${countNotes(ids.length)} forever?`, message: "This can't be undone.", confirmText: 'Delete forever',
        onConfirm: () => { stopSelecting(); setToast({ message: `${countNotes(ids.length)} deleted`, type: 'success' }); deleteNotesForever(ids); }
    });

    const allPinned = !none && picked.every(n => n.isPinned), allArchived = !none && picked.every(n => n.isArchived);
    const actions = currentView === 'trash' ? [
        ['Restore', Icons.RotateCcw, restore],
        ['Delete forever', Icons.Trash2, deleteForever]
    ] : [
        ['Tag', Icons.Tag, () => setOpen('tag')],
        ['Color', Icons.Palette, () => setOpen(open === 'color' ? null : 'color')],
        [allPinned ? 'Unpin' : 'Pin', Icons.Pin, () => setPinned(!allPinned)],
        allArchived || currentView === 'archive' ? ['Unarchive', Icons.Unarchive, () => setArchived(false)] : ['Archive', Icons.Archive, () => setArchived(true)],
        hasNotebooks && ['Move', Icons.Book, () => setOpen(open === 'move' ? null : 'move')],
        ['Trash', Icons.Trash, trash]
    ].filter(Boolean);
    const sharedNotebook = picked.every(n => notebookOf(n) === notebookOf(picked[0])) ? notebookOf(picked[0]) : null;
    return (
        <div role="toolbar" aria-label="Actions for the selected notes" className="k-select-bar relative shrink-0 z-30 flex justify-around sm:justify-center sm:gap-2 px-1 py-1 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-850">
            {open === 'color' && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2"><ColorPicker selectedColor={picked.every(n => n.color === picked[0]?.color) ? picked[0]?.color : null} onSelect={setColor} /></div>}
            {open === 'move' && <div className="absolute bottom-full right-2 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 mb-2"><window.NotebookMenu value={sharedNotebook} onPick={(id) => { setOpen(null); stopSelecting(); moveToNotebook(ids, id); }} /></div>}
            {actions.map(([label, ActionIcon, run]) => (
                <button key={label} onClick={run} disabled={none} className="flex-1 sm:flex-none min-w-0 sm:min-w-[60px] min-h-[52px] px-1 sm:px-2 flex flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-200 enabled:hover:bg-gray-100 dark:enabled:hover:bg-gray-700 disabled:opacity-40">
                    <ActionIcon size={20} />{label}
                </button>
            ))}
            {open === 'tag' && <PickTagModal picked={picked} onClose={() => setOpen(null)} onPick={setTag} />}
        </div>
    );
};

window.SelectHeader = SelectHeader;
window.SelectBar = SelectBar;
