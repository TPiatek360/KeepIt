// Notebooks: a filter over the notes, like a tag, except that every note is in exactly one.
// A note without a notebook, or whose notebook was removed, counts as being in the home notebook.

const HOME_NOTEBOOK = 'dump';
const NOTEBOOK_DEFAULTS = { on: false, list: [{ id: 'tidy', name: 'Tidy' }, { id: HOME_NOTEBOOK, name: 'Dump' }], share: HOME_NOTEBOOK, fresh: HOME_NOTEBOOK };

const useNotebooks = () => {
    const { notebookSettings, changeNotebookSettings } = window.useSettings();
    const { notebook, setNotebook } = window.useUI();
    const { on, list } = notebookSettings;
    const has = (id) => list.some(b => b.id === id);
    const idOf = (id) => has(id) ? id : HOME_NOTEBOOK;
    return {
        isOn: on, list,
        current: on && has(notebook) ? notebook : 'all',
        setCurrent: setNotebook,
        notebookOf: (note) => note?._path ? HOME_NOTEBOOK : idOf(note?.notebook), // A note shared with me carries its owner's notebook
        nameOf: (id) => list.find(b => b.id === idOf(id))?.name || '',
        shareTo: idOf(notebookSettings.share), newTo: idOf(notebookSettings.fresh),
        change: changeNotebookSettings
    };
};

const useMoveToNotebook = () => {
    const { changeNotes } = window.useNotes();
    const { notebookOf, nameOf } = useNotebooks();
    return (ids, id) => changeNotes(ids, (n) => notebookOf(n) === id ? null : { notebook: id },
        (count) => `${count === 1 ? 'Note' : `${count} notes`} moved to ${nameOf(id)}`, { keepsEditTime: true });
};

// Lets a finger drag a card: hold it until it lifts, then move. The browser's own touch dragging differs
// between devices, so this sends the same drag events a mouse does, and every drop place works with both.
const enableTouchDrag = () => {
    let press = null; // { card, x, y, timer } while a finger rests on a card
    let drag = null;  // { face, ghost, data, over } once it has lifted
    const send = (el, type, x, y) => el?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: drag.data, clientX: x, clientY: y }));
    const place = (x, y) => { drag.ghost.style.transform = `translate(${x - 90}px, ${y + 14}px)`; };
    const lift = () => {
        const { card, x, y } = press;
        const face = card.querySelector('.k-card-face');
        if (!face || !card.isConnected) return;
        const ghost = document.createElement('div');
        ghost.className = 'k-ghost fixed left-0 top-0 z-[80] w-[180px] truncate px-3 py-2 rounded-lg shadow-xl bg-slate-700 text-white text-sm font-semibold pointer-events-none';
        ghost.textContent = card.querySelector('.k-card-title')?.textContent || card.querySelector('.note-preview-content')?.textContent.trim().slice(0, 60) || 'Note';
        document.body.append(ghost);
        drag = { face, ghost, data: new DataTransfer(), over: null };
        document.documentElement.classList.add('k-touch-drag');
        card.style.opacity = 0.5;
        place(x, y);
        send(face, 'dragstart', x, y);
    };
    const finish = (dropAt) => {
        clearTimeout(press?.timer);
        if (drag) {
            if (dropAt) send(drag.over, 'drop', dropAt.clientX, dropAt.clientY); else send(drag.over, 'dragleave', 0, 0);
            send(drag.face.isConnected ? drag.face : document.body, 'dragend', 0, 0);
            drag.ghost.remove();
            press.card.style.opacity = '';
            document.documentElement.classList.remove('k-touch-drag');
        }
        press = drag = null;
    };
    const onStart = (e) => {
        if (press) { finish(); return; } // A second finger cancels
        const card = e.target.closest?.('.k-card');
        if (!card || e.touches.length > 1 || e.target.closest('button, .k-pick')) return;
        press = { card, x: e.touches[0].clientX, y: e.touches[0].clientY, timer: setTimeout(lift, 350) }; // Before the browser's own long press
    };
    const onMove = (e) => {
        if (!press) return;
        const { clientX: x, clientY: y } = e.touches[0];
        if (!drag) { if (Math.hypot(x - press.x, y - press.y) > 10) finish(); return; } // A scroll or a swipe
        e.preventDefault();
        e.stopPropagation();
        place(x, y);
        const over = document.elementFromPoint(x, y);
        if (over !== drag.over) { send(drag.over, 'dragleave', x, y); drag.over = over; send(over, 'dragenter', x, y); }
        send(over, 'dragover', x, y);
    };
    const onEnd = (e) => {
        if (drag) { e.preventDefault(); e.stopPropagation(); } // Not a tap on the card
        finish(e.changedTouches[0]);
    };
    const onCancel = () => finish();
    const hold = (e) => { if (drag && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } }; // The browser's menu or its own drag
    const listeners = [['touchstart', onStart], ['touchmove', onMove], ['touchend', onEnd], ['touchcancel', onCancel], ['contextmenu', hold], ['dragstart', hold]];
    const options = { capture: true, passive: false };
    listeners.forEach(([type, fn]) => document.addEventListener(type, fn, options));
    return () => { finish(); listeners.forEach(([type, fn]) => document.removeEventListener(type, fn, options)); };
};

// The switcher above the notes. While a card is dragged (hold it on a touchscreen), large drop targets cover it.
const NotebookBar = () => {
    const { isOn, list, current, setCurrent, nameOf } = useNotebooks();
    const { currentView } = window.useUI();
    const move = useMoveToNotebook();
    const [over, setOver] = React.useState(null);
    const [isDragging, setIsDragging] = React.useState(false);
    const isShown = isOn && currentView !== 'trash' && currentView !== 'stats';
    React.useEffect(() => {
        if (!isShown) return;
        let timer;
        // A moment later: changing the page right at the start makes the browser drop the drag
        const start = (e) => { if (e.target.closest?.('.k-card')) timer = setTimeout(() => setIsDragging(true), 50); };
        // Afterwards, so that the target is still there to receive the drop
        const end = () => { clearTimeout(timer); timer = setTimeout(() => { setIsDragging(false); setOver(null); }); };
        document.addEventListener('dragstart', start);
        document.addEventListener('dragend', end);
        document.addEventListener('drop', end, true);
        const stopTouchDrag = enableTouchDrag();
        return () => { stopTouchDrag(); end(); document.removeEventListener('dragstart', start); document.removeEventListener('dragend', end); document.removeEventListener('drop', end, true); };
    }, [isShown]);
    if (!isShown) return null;
    const drop = (id) => (e) => {
        e.preventDefault(); setOver(null);
        try {
            const data = JSON.parse(e.dataTransfer.getData('application/json'));
            if (data.type === 'NOTE') move([data.id], id);
        } catch (err) { console.error(err); }
    };
    return (
        <div className="relative shrink-0">
            <nav aria-label="Notebooks" className="k-books flex gap-1 px-3 sm:px-5 pt-2 overflow-x-auto">
                {[{ id: 'all', name: 'All' }, ...list].map(({ id, name }) => (
                    <button key={id} aria-pressed={current === id} onClick={() => setCurrent(id)}
                        className={`k-book shrink-0 min-h-[40px] px-4 rounded-lg text-sm font-medium whitespace-nowrap ${current === id
                            ? 'bg-slate-200 text-slate-800 dark:bg-slate-600 dark:text-white'
                            : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>{name}</button>
                ))}
            </nav>
            {isDragging && (
                <div className="k-drops absolute inset-x-0 top-0 z-40 flex flex-wrap gap-2 p-2 bg-white dark:bg-gray-850 border-b border-gray-200 dark:border-gray-700 shadow-lg">
                    {list.filter(b => b.id !== current).map(({ id, name }) => (
                        <div key={id} onDragEnter={(e) => { e.preventDefault(); setOver(id); }} onDragOver={(e) => { e.preventDefault(); if (over !== id) setOver(id); }} onDragLeave={() => setOver(null)} onDrop={drop(id)}
                            className={`k-drop flex-1 min-w-[30%] h-20 px-2 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-sm font-semibold ${over === id
                                ? 'border-slate-600 bg-slate-600 text-white' : 'border-gray-400 dark:border-gray-500 text-gray-700 dark:text-gray-200'}`}>
                            <Icons.Book size={20} className="pointer-events-none" /><span className="pointer-events-none max-w-full truncate">{name}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const NotebookMenu = ({ value, onPick }) => {
    const { list } = useNotebooks();
    return (
        <div role="menu" aria-label="Move to notebook" className="w-52 max-h-64 overflow-y-auto bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-100 dark:border-gray-700 py-1">
            {list.map(({ id, name }) => (
                <button key={id} role="menuitem" onClick={() => onPick(id)} className="w-full min-h-[44px] px-4 flex items-center justify-between gap-2 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">
                    <span className="truncate">{name}</span>{value === id && <Icons.Check size={16} className="shrink-0" />}
                </button>
            ))}
        </div>
    );
};

// In the open note: up to three notebooks are side by side, so moving takes one tap. More fold into a menu.
const NotebookPicker = ({ value, onChange }) => {
    const { isOn, list, notebookOf, nameOf } = useNotebooks();
    const [open, setOpen] = React.useState(false);
    if (!isOn) return null;
    const current = notebookOf({ notebook: value });
    if (list.length > 3) return (
        <div className="relative">
            {open && <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />}
            {open && <div className="absolute bottom-full left-0 mb-2 z-50"><NotebookMenu value={current} onPick={(id) => { onChange(id); setOpen(false); }} /></div>}
            <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`Notebook: ${nameOf(current)}`} className="min-h-[36px] px-3 flex items-center gap-1.5 rounded-lg text-sm font-medium bg-black/5 dark:bg-white/10 text-gray-700 dark:text-gray-200">
                <Icons.Book size={14} />{nameOf(current)}<Icons.ChevronDown size={14} />
            </button>
        </div>
    );
    return (
        <div role="group" aria-label="Notebook" className="flex p-0.5 rounded-lg bg-black/5 dark:bg-white/10">
            {list.map(({ id, name }) => (
                <button key={id} aria-pressed={current === id} onClick={() => onChange(id)} className={`k-book min-h-[36px] max-w-[110px] truncate px-3 rounded-md text-sm font-medium ${current === id
                    ? 'bg-slate-600 text-white' : 'text-gray-600 dark:text-gray-300'}`}>{name}</button>
            ))}
        </div>
    );
};

const NotebookSettings = () => {
    const { isOn, list, shareTo, newTo, change } = useNotebooks();
    const { setConfirmModal } = window.useUI();
    const [newName, setNewName] = React.useState('');
    const add = (e) => {
        e.preventDefault();
        const name = newName.trim();
        if (!name) return;
        change({ list: [...list, { id: window.generateNoteId(), name }] });
        setNewName('');
    };
    const rename = (id, name) => change({ list: list.map(b => b.id === id ? { ...b, name } : b) });
    const home = list.find(b => b.id === HOME_NOTEBOOK);
    const remove = (book) => setConfirmModal({
        isOpen: true, title: `Remove ${book.name}?`, message: `No notes are deleted. Notes in ${book.name} go to ${home.name}.`, confirmText: 'Remove',
        onConfirm: () => change({ list: list.filter(b => b.id !== book.id) })
    });
    const field = 'min-h-[44px] px-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-base text-gray-900 dark:text-white outline-none focus:border-slate-500';
    const label = 'text-sm font-medium text-gray-700 dark:text-gray-200';
    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <div className={label}>Use notebooks</div>
                    <div className="text-sm text-gray-500 dark:text-gray-400">When this is off, KeepIt looks as it did before. Your notes keep their notebooks.</div>
                </div>
                <button role="switch" aria-checked={isOn} aria-label="Use notebooks" onClick={() => change({ on: !isOn })} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${isOn ? 'bg-slate-700 dark:bg-slate-600' : 'bg-gray-200 dark:bg-gray-700'}`}>
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isOn ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
            </div>
            {isOn && <>
                <div className="space-y-2">
                    <div className={label}>Your notebooks</div>
                    {list.map(book => (
                        <div key={book.id} className="flex gap-2">
                            <input defaultValue={book.name} aria-label={`Rename ${book.name}`} maxLength={24}
                                onBlur={(e) => { const name = e.target.value.trim(); if (name) rename(book.id, name); else e.target.value = book.name; }}
                                onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} className={`${field} flex-1 min-w-0`} />
                            {book.id !== HOME_NOTEBOOK
                                ? <button onClick={() => remove(book)} aria-label={`Remove ${book.name}`} className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"><Icons.Trash size={18} /></button>
                                : <span className="w-11 shrink-0" />}
                        </div>
                    ))}
                    <form onSubmit={add} className="flex gap-2">
                        <input id="new-notebook" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={24} placeholder="New notebook" aria-label="New notebook" className={`${field} flex-1 min-w-0`} />
                        <button type="submit" aria-label="Add notebook" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg bg-slate-700 dark:bg-slate-600 text-white"><Icons.Plus size={18} /></button>
                    </form>
                </div>
                {[['Things you share to KeepIt go to', 'share', shareTo], ['New notes go to, when you are in All', 'fresh', newTo]].map(([text, key, value]) => (
                    <label key={key} className={`block ${label}`}>{text}
                        <select id={`notebook-${key}`} value={value} onChange={(e) => change({ [key]: e.target.value })} className={`${field} block w-full mt-1`}>
                            {list.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                    </label>
                ))}
            </>}
        </div>
    );
};

Object.assign(window, { NOTEBOOK_DEFAULTS, useNotebooks, useMoveToNotebook, NotebookBar, NotebookMenu, NotebookPicker, NotebookSettings });
