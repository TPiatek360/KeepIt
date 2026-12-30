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

// The switcher above the notes. With a mouse, a note can also be dropped on a notebook.
const NotebookBar = () => {
    const { isOn, list, current, setCurrent, nameOf } = useNotebooks();
    const { currentView } = window.useUI();
    const move = useMoveToNotebook();
    const [over, setOver] = React.useState(null);
    if (!isOn || currentView === 'trash' || currentView === 'stats') return null;
    const drop = (id) => (e) => {
        e.preventDefault(); setOver(null);
        try {
            const data = JSON.parse(e.dataTransfer.getData('application/json'));
            if (data.type === 'NOTE' && id !== 'all') move([data.id], id);
        } catch (err) { console.error(err); }
    };
    return (
        <nav aria-label="Notebooks" className="k-books shrink-0 flex gap-1 px-3 sm:px-5 pt-2 overflow-x-auto">
            {[{ id: 'all', name: 'All' }, ...list].map(({ id, name }) => (
                <button key={id} aria-pressed={current === id} onClick={() => setCurrent(id)}
                    onDragOver={(e) => { if (id !== 'all') { e.preventDefault(); setOver(id); } }} onDragLeave={() => setOver(null)} onDrop={drop(id)}
                    className={`k-book shrink-0 min-h-[40px] px-4 rounded-lg text-sm font-medium whitespace-nowrap ${over === id ? 'ring-2 ring-slate-400' : ''} ${current === id
                        ? 'bg-slate-200 text-slate-800 dark:bg-slate-600 dark:text-white'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>{name}</button>
            ))}
        </nav>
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
