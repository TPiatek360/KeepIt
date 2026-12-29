const AuthContext = React.createContext();
const SettingsContext = React.createContext();
const NoteContext = React.createContext();
const UIContext = React.createContext();

// --- UI Provider ---
const UIProvider = ({ children }) => {
    const [currentView, setCurrentView] = React.useState('notes');
    const [viewLayout, setViewLayout] = React.useState(() => localStorage.getItem('viewLayout') || 'grid'); // 'grid' or 'stacks'
    React.useEffect(() => { localStorage.setItem('viewLayout', viewLayout); }, [viewLayout]);
    const [notebook, setNotebook] = React.useState(() => localStorage.getItem('notebook') || 'all'); // Which notebook is on screen
    React.useEffect(() => { localStorage.setItem('notebook', notebook); }, [notebook]);
    const [searchQuery, setSearchQuery] = React.useState('');
    const [debouncedSearchQuery, setDebouncedSearchQuery] = React.useState('');
    const [tagSearchQuery, setTagSearchQuery] = React.useState('');
    const [selectedTags, setSelectedTags] = React.useState([]);
    const [isSidebarOpen, setIsSidebarOpen] = React.useState(window.innerWidth >= 768);
    const [toast, setToast] = React.useState(null);
    const [isSessionUnlocked, setIsSessionUnlocked] = React.useState(false);
    const [isSelectMode, setIsSelectMode] = React.useState(false);
    const [selectedNoteIds, setSelectedNoteIds] = React.useState(new Set());
    
    const [isEditorOpen, setIsEditorOpen] = React.useState(false);
    const [currentNote, setCurrentNote] = React.useState(null);
    const [noteHistory, setNoteHistory] = React.useState([]);
    const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
    const [isShareModalOpen, setIsShareModalOpen] = React.useState(false);
    const [isPinModalOpen, setIsPinModalOpen] = React.useState(false);
    const [pinModalMode, setPinModalMode] = React.useState('enter');
    const [noteToShare, setNoteToShare] = React.useState(null);
    const [pendingLockTag, setPendingLockTag] = React.useState(null);
    const [sortOrder, setSortOrder] = React.useState('date_desc');
    const [typeFilter, setTypeFilter] = React.useState('all');
    const [isCollapsed, setIsCollapsed] = React.useState(false);
    const [isLinksModalOpen, setIsLinksModalOpen] = React.useState(false);
    const [linkModalNote, setLinkModalNote] = React.useState(null);
    const [confirmModal, setConfirmModal] = React.useState({ isOpen: false, title: '', message: '', onConfirm: () => {} });
    const [promptModal, setPromptModal] = React.useState({ isOpen: false, title: '', message: '', onSubmit: () => {}, placeholder: '', defaultValue: '' });

    const [collapsedSections, setCollapsedSections] = React.useState(() => {
        try {
            const saved = localStorage.getItem('collapsedSections');
            if (saved) {
                const parsed = JSON.parse(saved);
                const restored = {};
                Object.keys(parsed).forEach(id => restored[id] = new Set(parsed[id]));
                return restored;
            }
        } catch (e) { console.error(e); }
        return {};
    });

    // Folded items per note, by the keys that parseMarkdown and refreshFolds give them (utils.js)
    const setFoldedItems = (noteId, change) => {
        setCollapsedSections(prev => {
            const next = { ...prev, [noteId]: change(prev[noteId] || new Set()) };
            if (next[noteId].size === 0) delete next[noteId];
            const serializable = {};
            Object.keys(next).forEach(id => serializable[id] = Array.from(next[id]));
            localStorage.setItem('collapsedSections', JSON.stringify(serializable));
            return next;
        });
    };
    const toggleSectionCollapse = (noteId, key) => setFoldedItems(noteId, folded => {
        const next = new Set(folded);
        if (!next.delete(key)) next.add(key);
        return next;
    });

    // The way back through followed links ends when the editor closes
    React.useEffect(() => { if (!isEditorOpen) setNoteHistory([]); }, [isEditorOpen]);
    
    React.useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    // Picking several notes to act on together. An open note is put away first, so the two can't clash.
    const startSelecting = () => {
        window.saveOpenNote?.();
        setIsEditorOpen(false);
        setSelectedNoteIds(new Set());
        setIsSelectMode(true);
    };
    const stopSelecting = () => { setIsSelectMode(false); setSelectedNoteIds(new Set()); };

    const handleInternalLinkClick = (targetId, notes) => {
        let target = notes.find(n => n.shortId === targetId || n.id === targetId);
        
        // Safety: If not in notes, check if it's the currentNote
        if (!target && currentNote && (currentNote.id === targetId || currentNote.shortId === targetId)) {
            target = currentNote;
        }

        if (target) {
            // Check for even fresher version in localStorage pending buffer
            const pendingKey = `pending_save_${target.id}`;
            const localRaw = localStorage.getItem(pendingKey);
            let freshTarget = target;
            if (localRaw) {
                try {
                    const localData = JSON.parse(localRaw);
                    if (localData && (!target.updatedAt || localData.localSavedAt / 1000 > (target.updatedAt.seconds || 0))) {
                        console.log(`[DEBUG] Found fresher local version for ${target.id} in buffer.`);
                        freshTarget = { ...target, ...localData, updatedAt: { seconds: Math.floor(localData.localSavedAt / 1000) } };
                    }
                } catch (e) {}
            }

            const latestNote = (currentNote?.id === freshTarget.id && (!freshTarget.updatedAt || (currentNote.updatedAt?.seconds || 0) >= (freshTarget.updatedAt?.seconds || 0)))
                ? currentNote 
                : freshTarget;

            if (isEditorOpen && currentNote?.id && currentNote.id !== latestNote.id) {
                setNoteHistory(prev => [...prev, currentNote.id]);
            }
            
            setCurrentNote(latestNote);
            setIsEditorOpen(true);
        } else {
            setToast({ message: "Linked note not found.", type: 'error' });
        }
    };
    const handleBack = (notes) => {
        if (noteHistory.length === 0) return;
        const prevId = noteHistory[noteHistory.length - 1];
        let prevNote = notes.find(n => n.id === prevId);

        if (prevNote) {
            // Check for even fresher version in localStorage pending buffer
            const pendingKey = `pending_save_${prevNote.id}`;
            const localRaw = localStorage.getItem(pendingKey);
            let freshPrev = prevNote;
            if (localRaw) {
                try {
                    const localData = JSON.parse(localRaw);
                    if (localData && (!prevNote.updatedAt || localData.localSavedAt / 1000 > (prevNote.updatedAt.seconds || 0))) {
                        freshPrev = { ...prevNote, ...localData, updatedAt: { seconds: Math.floor(localData.localSavedAt / 1000) } };
                    }
                } catch (e) {}
            }

            const latestNote = (currentNote?.id === freshPrev.id && (!freshPrev.updatedAt || (currentNote.updatedAt?.seconds || 0) >= (freshPrev.updatedAt?.seconds || 0)))
                ? currentNote 
                : freshPrev;

            setNoteHistory(prev => prev.slice(0, -1)); 
            setCurrentNote(latestNote); 
        } else {
            setNoteHistory(prev => prev.slice(0, -1));
        }
    };

    // Runs the action now, or once the right PIN has been entered
    const afterUnlockRef = React.useRef(null);
    const requireUnlock = (action) => {
        if (isSessionUnlocked) { action?.(); return; }
        afterUnlockRef.current = action || null;
        setPinModalMode('enter');
        setIsPinModalOpen(true);
    };
    const unlockSession = () => requireUnlock();
    const closePinModal = () => {
        afterUnlockRef.current = null;
        setPendingLockTag(null);
        setIsPinModalOpen(false);
    };
    const finishUnlock = () => {
        const action = afterUnlockRef.current;
        setIsSessionUnlocked(true);
        closePinModal();
        action?.();
    };

    return (
        <UIContext.Provider value={{
            currentView, setCurrentView, viewLayout, setViewLayout, notebook, setNotebook,
            searchQuery, setSearchQuery, debouncedSearchQuery, setDebouncedSearchQuery,
            tagSearchQuery, setTagSearchQuery,
            selectedTags, setSelectedTags, isSidebarOpen, setIsSidebarOpen, toast, setToast,
            isSessionUnlocked, setIsSessionUnlocked, isSelectMode, startSelecting, stopSelecting, selectedNoteIds, setSelectedNoteIds,
            collapsedSections, toggleSectionCollapse, setFoldedItems,
            isEditorOpen, setIsEditorOpen, currentNote, setCurrentNote, noteHistory, setNoteHistory,
            isSettingsOpen, setIsSettingsOpen, isShareModalOpen, setIsShareModalOpen,
            isPinModalOpen, setIsPinModalOpen, pinModalMode, setPinModalMode,
            noteToShare, setNoteToShare, pendingLockTag, setPendingLockTag,
            sortOrder, setSortOrder, typeFilter, setTypeFilter,
            isCollapsed, setIsCollapsed,
            isLinksModalOpen, setIsLinksModalOpen, linkModalNote, setLinkModalNote,
            confirmModal, setConfirmModal, promptModal, setPromptModal,
            handleInternalLinkClick, handleBack, unlockSession, requireUnlock, closePinModal, finishUnlock
        }}>
            {children}
        </UIContext.Provider>
    );
};

// --- Auth Provider ---
const AuthProvider = ({ children }) => {
    const { setToast } = React.useContext(UIContext);
    const [user, setUser] = React.useState(null);
    const [isAuthLoading, setIsAuthLoading] = React.useState(true);

    React.useEffect(() => {
        const initAuth = async () => { 
            if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                await signInWithCustomToken(auth, __initial_auth_token); 
            }
        };
        initAuth();
        const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
            setUser(currentUser);
            setIsAuthLoading(false);
        });
        return () => unsubscribe();
    }, []);

    const handleLogin = async () => { 
        try { 
            await signInWithPopup(auth, googleProvider); 
        } catch (error) { 
            console.error("Login Error:", error); 
            let msg = "Login failed";
            if (error.code === 'auth/popup-closed-by-user') msg = "Login cancelled";
            else if (error.code === 'auth/cancelled-popup-request') msg = "Popup cancelled";
            else if (error.code === 'auth/popup-blocked') msg = "Popup blocked by browser";
            else if (error.message) msg = `Login error: ${error.message}`;
            setToast({ message: msg, type: 'error' }); 
        } 
    };
    const handleLogout = async () => { try { await window.reminderDevice.turnOff(user.uid); } catch (error) { console.error(error); } try { await signOut(auth); } catch (error) { console.error(error); } };

    return (
        <AuthContext.Provider value={{ user, setUser, isAuthLoading, handleLogin, handleLogout }}>
            {children}
        </AuthContext.Provider>
    );
};

// --- Settings Provider ---
const SettingsProvider = ({ children }) => {
    const { user } = React.useContext(AuthContext);
    const {
        setToast, isSessionUnlocked, setIsSessionUnlocked, requireUnlock, finishUnlock,
        pendingLockTag, setPendingLockTag, setPinModalMode, setIsPinModalOpen
    } = React.useContext(UIContext);
    const [theme, setTheme] = React.useState(() => localStorage.getItem('theme') || 'system');
    const [look, setLook] = React.useState(() => localStorage.getItem('look') || 'classic'); // 'classic', 'quiet', 'sticky', 'split'
    const [smallSubtags, setSmallSubtags] = React.useState(() => localStorage.getItem('smallSubtags') === 'true');
    const [notebookSettings, setNotebookSettings] = React.useState(() => {
        try { return { ...window.NOTEBOOK_DEFAULTS, ...JSON.parse(localStorage.getItem('notebookSettings')) }; } catch (e) { return window.NOTEBOOK_DEFAULTS; }
    });
    const [pinnedTags, setPinnedTags] = React.useState([]);
    const [lockedTags, setLockedTags] = React.useState([]);
    const [locksKnown, setLocksKnown] = React.useState(false);
    const [excludedTags, setExcludedTags] = React.useState([]);
    const [knownTags, setKnownTags] = React.useState([]);
    const [tagParents, setTagParents] = React.useState({});
    const [tagOrders, setTagOrders] = React.useState({});
    const [tagLayout, setTagLayout] = React.useState({});
    const [userPin, setUserPin] = React.useState(null);
    const [fontSize, setFontSize] = React.useState(() => parseInt(localStorage.getItem('fontSize')) || 15);
    const [fontFamily, setFontFamily] = React.useState(() => localStorage.getItem('fontFamily') || 'sans');
    const [previewLineLimit, setPreviewLineLimit] = React.useState(() => parseInt(localStorage.getItem('previewLineLimit')) || 2);
    const [globalPreviewLineLimit, setGlobalPreviewLineLimit] = React.useState(() => parseInt(localStorage.getItem('globalPreviewLineLimit')) || 0);
    const [recentTags, setRecentTags] = React.useState([]);
    const [tagUsageCounts, setTagUsageCounts] = React.useState({});
    const [maxRecentTags, setMaxRecentTags] = React.useState(() => parseInt(localStorage.getItem('maxRecentTags')) || 5);
    const [maxFavoriteTags, setMaxFavoriteTags] = React.useState(() => parseInt(localStorage.getItem('maxFavoriteTags')) || 5);

    // Apply global font settings
    React.useEffect(() => {
        let styleTag = document.getElementById('global-typography-styles');
        if (!styleTag) {
            styleTag = document.createElement('style');
            styleTag.id = 'global-typography-styles';
            document.head.appendChild(styleTag);
        }
        const fontStack = fontFamily === 'serif' 
            ? 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif'
            : 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
        
        styleTag.innerHTML = `
            :root {
                font-size: ${fontSize}px;
            }
            body, .editor-container, .list-item-editor, h1, h2, h3, h4, p, span, input, textarea, button {
                font-family: ${fontStack} !important;
            }
        `;
    }, [fontSize, fontFamily]);

    const [saturation, setSaturation] = React.useState(() => parseFloat(localStorage.getItem('saturation')) || 1);
    const [cardBrightness, setCardBrightness] = React.useState(() => parseFloat(localStorage.getItem('cardBrightness')) || 1);
    const [borderBrightness, setBorderBrightness] = React.useState(() => parseFloat(localStorage.getItem('borderBrightness')) || 1);
    const [textWrap, setTextWrap] = React.useState(() => localStorage.getItem('textWrap') !== 'false');
    const [matchHeight, setMatchHeight] = React.useState(() => localStorage.getItem('matchHeight') !== 'false');
    const [checklistPadding, setChecklistPadding] = React.useState(() => parseInt(localStorage.getItem('checklistPadding')) || 0);
    const [bulletPadding, setBulletPadding] = React.useState(() => parseInt(localStorage.getItem('bulletPadding')) || 0);
    const [mobileLayout, setMobileLayout] = React.useState(() => localStorage.getItem('mobileLayout') || 'grid-1');
    const [linkOpenBehavior, setLinkOpenBehavior] = React.useState(() => localStorage.getItem('linkOpenBehavior') || 'newWindow');
    const [maxColumns, setMaxColumns] = React.useState(() => parseInt(localStorage.getItem('maxColumns')) || 6);

    const [relationshipTypes, setRelationshipTypes] = React.useState([
        { id: 'parent', forward: 'Parent of', reverse: 'Child of' },
        { id: 'expands', forward: 'Expands', reverse: 'Expanded by' },
        { id: 'causes', forward: 'Causes', reverse: 'Caused by' },
        { id: 'prevents', forward: 'Prevents', reverse: 'Prevented by' },
        { id: 'explains', forward: 'Explains', reverse: 'Explained by' },
        { id: 'related', forward: 'Related to', reverse: 'Related to' }
    ]);
    const [savedViewport, setSavedViewport] = React.useState(null);
    const [snapshots, setSnapshots] = React.useState([]);
    
    const isSyncingFromServer = React.useRef(false);
    const settingsLoaded = React.useRef(false); // Until the saved settings arrive, this device must not overwrite them

    const handleAddRelationshipType = async (newType) => {
        if (!user) return;
        const updatedTypes = [...relationshipTypes, newType];
        setRelationshipTypes(updatedTypes);
        try { await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { relationshipTypes: updatedTypes }, { merge: true }); } catch (err) {}
    };

    // --- Apply Theme Logic ---
    React.useEffect(() => {
        const root = window.document.documentElement;
        const applyTheme = (t) => {
            root.classList.remove('dark');
            root.removeAttribute('data-theme');
            const isDarkSystem = window.matchMedia('(prefers-color-scheme: dark)').matches;
            if (t === 'system') { if (isDarkSystem) root.classList.add('dark'); }
            else if (t === 'dark') root.classList.add('dark');
            else if (t === 'midnight' || t === 'nord' || t === 'twilight') { root.classList.add('dark'); root.setAttribute('data-theme', t); }
            else if (t === 'sepia') root.setAttribute('data-theme', t);
            
            // Colours the phone's own bars
            const metaThemeColor = document.querySelector('meta[name="theme-color"]');
            const lookGround = look === 'classic' ? '' : getComputedStyle(root).getPropertyValue('--k-ground').trim();
            if (lookGround) metaThemeColor?.setAttribute('content', lookGround);
            else if (t === 'midnight') metaThemeColor?.setAttribute('content', '#000000');
            else if (t === 'sepia') metaThemeColor?.setAttribute('content', '#f8f1e3');
            else if (t === 'nord') metaThemeColor?.setAttribute('content', '#2e3440');
            else if (t === 'twilight') metaThemeColor?.setAttribute('content', '#5e626a');
            else if (root.classList.contains('dark')) metaThemeColor?.setAttribute('content', '#111827');
            else metaThemeColor?.setAttribute('content', '#f9fafb');
        };
        applyTheme(theme);
        localStorage.setItem('theme', theme);
        if (theme === 'system') {
            const m = window.matchMedia('(prefers-color-scheme: dark)');
            const h = () => applyTheme('system');
            m.addEventListener('change', h);
            return () => m.removeEventListener('change', h);
        }
    }, [theme, look]);

    // --- Apply Look (all styling lives in css/looks.css) ---
    React.useLayoutEffect(() => {
        const root = window.document.documentElement;
        root.setAttribute('data-look', look);
        root.classList.toggle('small-subtags', smallSubtags);
        localStorage.setItem('look', look);
        localStorage.setItem('smallSubtags', smallSubtags);
    }, [look, smallSubtags]);

    React.useEffect(() => { localStorage.setItem('notebookSettings', JSON.stringify(notebookSettings)); }, [notebookSettings]);

    // 1. Sync FROM server
    React.useEffect(() => {
        if (!user) return;
        const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general');
        settingsLoaded.current = false;
        // Notes can arrive before the settings, so this device remembers which tags were locked
        const locksKey = `locked_tags_${user.uid}`;
        let rememberedLocks = null;
        try { rememberedLocks = JSON.parse(localStorage.getItem(locksKey)); } catch (e) {}
        setLockedTags(rememberedLocks || []);
        setLocksKnown(!!rememberedLocks);
        setUserPin(null);
        setIsSessionUnlocked(false);
        const unsubSettings = onSnapshot(settingsRef, (docSnap) => {
            if (docSnap.exists() || !docSnap.metadata.fromCache) {
                settingsLoaded.current = true;
                const locks = docSnap.data()?.lockedTags || [];
                setLockedTags(locks);
                setLocksKnown(true);
                setNotebookSettings({ ...window.NOTEBOOK_DEFAULTS, ...docSnap.data()?.notebookSettings });
                try { localStorage.setItem(locksKey, JSON.stringify(locks)); } catch (e) {}
            }
            if (docSnap.exists()) {
                isSyncingFromServer.current = true;
                const data = docSnap.data();
                if (data.theme) setTheme(data.theme);
                if (data.look) setLook(data.look);
                if (data.smallSubtags !== undefined) setSmallSubtags(data.smallSubtags);
                if (data.pinnedTags) setPinnedTags(data.pinnedTags);
                if (data.excludedTags) setExcludedTags(data.excludedTags);
                if (data.knownTags) setKnownTags(data.knownTags);
                if (data.tagOrders) setTagOrders(data.tagOrders);
                if (data.tagLayout) setTagLayout(data.tagLayout);
                if (data.pin) setUserPin(data.pin);
                if (data.fontSize) setFontSize(data.fontSize);
                if (data.fontFamily) setFontFamily(data.fontFamily);
                if (data.previewLineLimit) setPreviewLineLimit(data.previewLineLimit);
                if (data.globalPreviewLineLimit !== undefined) setGlobalPreviewLineLimit(data.globalPreviewLineLimit);
                if (data.recentTags) setRecentTags(data.recentTags);
                if (data.tagUsageCounts) setTagUsageCounts(data.tagUsageCounts);
                if (data.maxRecentTags) setMaxRecentTags(data.maxRecentTags);
                if (data.maxFavoriteTags) setMaxFavoriteTags(data.maxFavoriteTags);
                if (data.saturation) setSaturation(data.saturation);
                if (data.cardBrightness) setCardBrightness(data.cardBrightness);
                if (data.borderBrightness) setBorderBrightness(data.borderBrightness);
                if (data.textWrap !== undefined) setTextWrap(data.textWrap);
                if (data.matchHeight !== undefined) setMatchHeight(data.matchHeight);
                if (data.checklistPadding) setChecklistPadding(data.checklistPadding);
                if (data.bulletPadding) setBulletPadding(data.bulletPadding);
                if (data.mobileLayout) setMobileLayout(data.mobileLayout);
                if (data.linkOpenBehavior) setLinkOpenBehavior(data.linkOpenBehavior);
                if (data.maxColumns) setMaxColumns(data.maxColumns);
                if (data.relationshipTypes) setRelationshipTypes(data.relationshipTypes);
                if (data.savedViewport) setSavedViewport(data.savedViewport);
                if (data.tagGraph) setTagParents(data.tagGraph);
                setTimeout(() => { isSyncingFromServer.current = false; }, 100);
            }
        });

        const layoutsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'layouts');
        const unsubSnapshots = onSnapshot(query(layoutsRef, orderBy('createdAt', 'desc')), (snap) => {
            setSnapshots(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        });

        return () => { unsubSettings(); unsubSnapshots(); };
    }, [user]);

    // 2. Sync TO server (Debounced)
    React.useEffect(() => {
        if (!user || isSyncingFromServer.current) return;
        const timer = setTimeout(() => {
            const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general');
            localStorage.setItem('fontSize', fontSize);
            localStorage.setItem('fontFamily', fontFamily);
            localStorage.setItem('previewLineLimit', previewLineLimit);
            localStorage.setItem('globalPreviewLineLimit', globalPreviewLineLimit);
            localStorage.setItem('saturation', saturation);
            localStorage.setItem('cardBrightness', cardBrightness);
            localStorage.setItem('borderBrightness', borderBrightness);
            localStorage.setItem('textWrap', textWrap);
            localStorage.setItem('matchHeight', matchHeight);
            localStorage.setItem('checklistPadding', checklistPadding);
            localStorage.setItem('bulletPadding', bulletPadding);
            localStorage.setItem('mobileLayout', mobileLayout);
            localStorage.setItem('linkOpenBehavior', linkOpenBehavior);
            localStorage.setItem('maxColumns', maxColumns);
            localStorage.setItem('maxRecentTags', maxRecentTags);
            localStorage.setItem('maxFavoriteTags', maxFavoriteTags);
            if (!settingsLoaded.current) return;
            setDoc(settingsRef, { 
                theme, look, smallSubtags, fontSize, fontFamily, previewLineLimit, globalPreviewLineLimit, saturation, 
                cardBrightness, borderBrightness, textWrap, matchHeight, 
                checklistPadding, bulletPadding, mobileLayout, linkOpenBehavior, maxColumns,
                recentTags, tagUsageCounts, maxRecentTags, maxFavoriteTags
            }, { merge: true }).catch(console.error);
        }, 500); 
        return () => clearTimeout(timer);
    }, [user, theme, look, smallSubtags, fontSize, fontFamily, previewLineLimit, globalPreviewLineLimit, saturation, cardBrightness, borderBrightness, textWrap, matchHeight, checklistPadding, bulletPadding, mobileLayout, linkOpenBehavior, maxColumns, recentTags, tagUsageCounts, maxRecentTags, maxFavoriteTags]);

    const tagChildren = React.useMemo(() => {
        const children = {};
        Object.entries(tagParents).forEach(([child, parents]) => {
            if (!Array.isArray(parents)) return;
            parents.forEach(pObj => {
                const pId = typeof pObj === 'string' ? pObj : pObj.id;
                const type = typeof pObj === 'string' ? 'parent' : pObj.type;
                if (!children[pId]) children[pId] = [];
                children[pId].push({ id: child, type });
            });
        });
        return children;
    }, [tagParents]);

    const trackTagUsage = (tag) => {
        if (!tag || tag === 'shared') return;
        setRecentTags(prev => {
            const next = [tag, ...prev.filter(t => t !== tag)].slice(0, maxRecentTags * 2); // Keep double for safety
            return next;
        });
        setTagUsageCounts(prev => ({
            ...prev,
            [tag]: (prev[tag] || 0) + 1
        }));
    };

    const toggleTagExclude = async (tag) => {
        if (!user) return;
        const newExcluded = excludedTags.includes(tag) ? excludedTags.filter(t => t !== tag) : [...excludedTags, tag];
        try { await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { excludedTags: newExcluded }, { merge: true }); } catch(err) {}
    };

    // Saves only what changed, so a device that was offline can't put back an old list of notebooks
    const changeNotebookSettings = (part) => {
        if (!user) return;
        setNotebookSettings(prev => ({ ...prev, ...part }));
        setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { notebookSettings: part }, { merge: true })
            .catch(err => console.error("Notebooks not saved:", err));
    };

    const toggleTagPin = async (tag) => {
        if (!user) return;
        const newPinned = pinnedTags.includes(tag) ? pinnedTags.filter(t => t !== tag) : [...pinnedTags, tag];
        try { await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { pinnedTags: newPinned }, { merge: true }); } catch(err) {}
    };

    const wouldCreateCycle = (child, newParent) => {
        if (child === newParent) return true;
        const visited = new Set();
        const stack = [newParent]; 
        while (stack.length) {
            const current = stack.pop();
            if (current === child) return true;
            if (visited.has(current)) continue;
            visited.add(current);
            (tagParents[current] || []).forEach(pObj => stack.push(pObj.id || pObj));
        }
        return false;
    };

    const handleMoveTag = async (childTag, newParent, isAdding = false, oldParent = null, type = 'parent') => {
        if (!user || childTag === newParent) return;
        if (newParent && wouldCreateCycle(childTag, newParent)) { 
            if (window.setToast) window.setToast({ message: "Cannot move: Cycle detected", type: "error" }); 
            return; 
        }
        const newParentsMap = { ...tagParents };
        if (newParent) {
            const newRel = { id: newParent, type };
            if (isAdding) { const cur = newParentsMap[childTag] ? [...newParentsMap[childTag]] : []; if (!cur.some(p => p.id === newParent)) newParentsMap[childTag] = [...cur, newRel]; }
            else { if (oldParent) { const filtered = (newParentsMap[childTag] || []).filter(p => p.id !== oldParent); if (!filtered.some(p => p.id === newParent)) newParentsMap[childTag] = [...filtered, newRel]; else newParentsMap[childTag] = filtered; } else newParentsMap[childTag] = [newRel]; }
        } else { if (oldParent) newParentsMap[childTag] = (newParentsMap[childTag] || []).filter(p => p.id !== oldParent); else newParentsMap[childTag] = []; }
        setTagParents(newParentsMap);
        try { await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { tagGraph: newParentsMap }, { merge: true }); } catch(err) {}
    };

    const toggleTagLock = (tag) => {
        if (!user) return;
        if (!userPin) {
            // Without the saved settings we can't tell whether a PIN exists, and must not replace it
            if (!settingsLoaded.current) { setToast({ message: "Still loading your settings. Try again in a moment.", type: 'info' }); return; }
            setPendingLockTag(tag); setPinModalMode('create'); setIsPinModalOpen(true);
            return;
        }
        const isLocked = lockedTags.includes(tag);
        const save = () => setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { lockedTags: isLocked ? arrayRemove(tag) : arrayUnion(tag) }, { merge: true }).catch(console.error);
        if (isLocked) requireUnlock(save); else save();
    };

    // Until the list of locked tags is known, every tagged note counts as locked
    const isNoteLocked = React.useCallback(
        (note) => !isSessionUnlocked && !!note?.tags?.some(t => !locksKnown || lockedTags.includes(t)),
        [isSessionUnlocked, locksKnown, lockedTags]
    );
    // Stand-ins for screens that show several notes at once. handleSaveNote refuses them.
    const maskLockedNotes = React.useCallback((list) => list.map(n => isNoteLocked(n)
        ? { ...n, _masked: true, title: 'Locked note', content: '', attachments: [], checklistItems: [] }
        : n), [isNoteLocked]);

    const getAllDescendants = React.useCallback((rootTag, includeSelf = true) => {
        const descendants = new Set();
        const stack = [rootTag];
        while (stack.length) {
            const current = stack.pop();
            if (descendants.has(current)) continue;
            if (current !== rootTag || includeSelf) descendants.add(current);
            (tagChildren[current] || []).forEach(child => stack.push(child.id));
        }
        return Array.from(descendants);
    }, [tagChildren]);

    const handleRenameTag = async (oldTag, newTag) => { if (!user) return; try { const snapshot = await getDocs(query(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'), where('tags', 'array-contains', oldTag))); const batch = writeBatch(db); snapshot.docs.forEach(docSnap => batch.update(docSnap.ref, { tags: [...new Set((docSnap.data().tags || []).map(t => t === oldTag ? newTag : t))] })); const newParentsMap = { ...tagParents }; if (newParentsMap[oldTag] !== undefined) { newParentsMap[newTag] = newParentsMap[oldTag]; delete newParentsMap[oldTag]; } Object.keys(newParentsMap).forEach(child => { newParentsMap[child] = (newParentsMap[child] || []).map(p => (p.id || p) === oldTag ? { ...p, id: newTag } : p); }); const rename = (list) => [...new Set(list.map(t => t === oldTag ? newTag : t))]; batch.update(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { tagGraph: newParentsMap, knownTags: rename(knownTags), lockedTags: rename(lockedTags), pinnedTags: rename(pinnedTags), excludedTags: rename(excludedTags) }); await batch.commit(); } catch(err) {} };
    const handleDeleteTag = (tagToDelete) => {
        // Deleting a locked tag also removes its lock
        if (lockedTags.includes(tagToDelete)) requireUnlock(() => deleteTag(tagToDelete));
        else deleteTag(tagToDelete);
    };
    const deleteTag = async (tagToDelete) => {
        if (!user) return;
        try {
            const snapshot = await getDocs(query(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'), where('tags', 'array-contains', tagToDelete)));
            const batch = writeBatch(db);
            snapshot.docs.forEach(docSnap => batch.update(docSnap.ref, { tags: (docSnap.data().tags || []).filter(t => t !== tagToDelete) }));
            
            const newParentsMap = { ...tagParents };
            delete newParentsMap[tagToDelete];
            Object.keys(newParentsMap).forEach(child => {
                newParentsMap[child] = (newParentsMap[child] || []).filter(p => (p.id || p) !== tagToDelete);
            });

            // Scrub from arrays in settings
            const updates = {
                tagGraph: newParentsMap,
                knownTags: knownTags.filter(t => t !== tagToDelete),
                pinnedTags: pinnedTags.filter(t => t !== tagToDelete),
                lockedTags: lockedTags.filter(t => t !== tagToDelete),
                excludedTags: excludedTags.filter(t => t !== tagToDelete)
            };

            batch.update(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), updates);
            await batch.commit();
        } catch(err) {
            console.error("Delete tag failed:", err);
        }
    };
    const handleRefreshTags = async () => { try { const snapshot = await getDocs(query(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'))); const allUsedTags = new Set(); snapshot.docs.forEach(doc => doc.data().tags?.forEach(t => allUsedTags.add(t))); await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { knownTags: Array.from(allUsedTags) }, { merge: true }); } catch (err) {} };
    
    // Backups read every note from the server, whatever is on screen: active, archived and trashed
    const collectBackup = async (loadedNotes) => {
        const [settingsSnap, notesSnap] = await Promise.all([
            getDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general')),
            getDocs(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'))
        ]);
        if (notesSnap.metadata.fromCache) throw new Error('offline');
        const own = notesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const ownIds = new Set(own.map(n => n.id));
        const shared = (loadedNotes || []).filter(n => n._path && !ownIds.has(n.id)).map(({ _path, ...n }) => n);
        return { settings: settingsSnap.data() || {}, notes: [...own, ...shared] };
    };
    const reportBackup = (message, type) => { if (window.setToast) window.setToast({ message, type }); };
    const backupError = (err) => {
        console.error('Backup failed:', err);
        reportBackup(err.message === 'offline' ? 'Backup needs an internet connection. Nothing was saved.' : 'Backup failed. Nothing was saved.', 'error');
    };
    // Backups hold locked notes in readable form
    const handleBulkExport = (notes) => lockedTags.length > 0 ? requireUnlock(() => exportBackup(notes)) : exportBackup(notes);
    const handleDriveBackup = (notes) => lockedTags.length > 0 ? requireUnlock(() => driveBackup(notes)) : driveBackup(notes);
    const exportBackup = async (notes) => {
        try {
            const backup = await collectBackup(notes);
            const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'keepit_backup.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            reportBackup(`Backup downloaded: ${backup.notes.length} notes`, 'success');
        } catch (err) { backupError(err); }
    };
    const driveBackup = async (notes) => {
        try {
            const provider = new GoogleAuthProvider();
            provider.addScope('https://www.googleapis.com/auth/drive.file');
            const result = await signInWithPopup(auth, provider);
            const backup = await collectBackup(notes);
            const body = `--foo\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ name: 'keepit_backup.json', mimeType: 'application/json' })}\r\n--foo\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(backup)}\r\n--foo--`;
            const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Authorization': `Bearer ${GoogleAuthProvider.credentialFromResult(result).accessToken}`, 'Content-Type': 'multipart/related; boundary=foo' }, body });
            if (!response.ok) throw new Error(`Drive upload returned ${response.status}`);
            reportBackup(`Backup saved to Drive: ${backup.notes.length} notes`, 'success');
        } catch (err) { backupError(err); }
    };

    const handlePinSubmit = async (enteredPin, mode) => {
        const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general');
        const hashed = await window.hashPin(enteredPin);
        if (mode === 'create') {
            setDoc(settingsRef, { pin: hashed, ...(pendingLockTag ? { lockedTags: arrayUnion(pendingLockTag) } : {}) }, { merge: true })
                .catch(err => { console.error(err); setToast({ message: "Your PIN couldn't be saved.", type: 'error' }); });
            finishUnlock();
            return;
        }
        const isHashed = userPin?.length === 64;
        if (!userPin || (isHashed ? hashed : enteredPin) !== userPin) {
            setToast({ message: "Incorrect PIN", type: "error" });
            return;
        }
        if (!isHashed) setDoc(settingsRef, { pin: hashed }, { merge: true }).catch(console.error);
        finishUnlock();
    };
    // A forgotten PIN can be replaced after signing in to the same Google account again
    const handleForgotPin = async () => {
        try {
            await reauthenticateWithPopup(auth.currentUser, googleProvider);
            setPinModalMode('create');
        } catch (err) {
            console.error("Could not confirm the account:", err);
            setToast({ message: "Couldn't confirm it's you, so your PIN hasn't changed.", type: 'error' });
        }
    };

    const handleSaveTagLayout = async (tag, x, y) => { try { await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { tagLayout: { ...tagLayout, [tag]: { x, y } } }, { merge: true }); } catch (err) {} };
    const handleBatchSaveLayout = async (updates, viewport = null) => { if (!user) return; const batch = writeBatch(db); if (updates?.length > 0) { updates.filter(u => u.type === 'note').forEach(u => batch.update(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', u.id), { x: u.x, y: u.y })); const tagUpdates = updates.filter(u => u.type === 'tag'); if (tagUpdates.length > 0) { const newLayout = { ...tagLayout }; tagUpdates.forEach(t => { newLayout[t.id] = { x: t.x, y: t.y }; }); batch.update(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { tagLayout: newLayout }); } } if (viewport) batch.set(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'general'), { savedViewport: viewport }, { merge: true }); try { await batch.commit(); } catch (err) {} };
    const handleSaveSnapshot = async (name, nodes, viewport) => { try { await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'layouts'), { name, createdAt: serverTimestamp(), nodes: nodes.map(n => ({ id: n.originalId || n.id, x: Math.round(n.x), y: Math.round(n.y), type: n.nodeType })), viewport }); } catch (err) {} };
    const handleLoadSnapshot = async (snapshotId) => { try { const snap = await getDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'layouts', snapshotId)); if (snap.exists()) { const data = snap.data(); await handleBatchSaveLayout(data.nodes, data.viewport); } } catch (err) {} };
    const handleDeleteSnapshot = async (snapshotId) => { try { await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'layouts', snapshotId)); } catch (err) {} };

    return (
        <SettingsContext.Provider value={{
            theme, setTheme, look, setLook, smallSubtags, setSmallSubtags, notebookSettings, changeNotebookSettings, pinnedTags, setPinnedTags, lockedTags, setLockedTags, excludedTags, setExcludedTags,
            knownTags, setKnownTags, tagParents, setTagParents, tagChildren, tagOrders, setTagOrders,
            tagLayout, setTagLayout, userPin, setUserPin, fontSize, setFontSize, fontFamily, setFontFamily,
            previewLineLimit, setPreviewLineLimit,
            globalPreviewLineLimit, setGlobalPreviewLineLimit,
            saturation, setSaturation, cardBrightness, setCardBrightness, borderBrightness, setBorderBrightness,
            textWrap, setTextWrap, matchHeight, setMatchHeight, checklistPadding, setChecklistPadding, bulletPadding, setBulletPadding,
            mobileLayout, setMobileLayout, linkOpenBehavior, setLinkOpenBehavior,
            maxColumns, setMaxColumns,
            recentTags, tagUsageCounts, maxRecentTags, maxFavoriteTags, setMaxRecentTags, setMaxFavoriteTags, trackTagUsage,
            relationshipTypes, setRelationshipTypes, handleAddRelationshipType,
            savedViewport, setSavedViewport, snapshots,
            toggleTagExclude, toggleTagPin, handleMoveTag, toggleTagLock,
            getAllDescendants, handleRenameTag, handleDeleteTag, handleRefreshTags, handleBulkExport, handleDriveBackup,
            handlePinSubmit, handleForgotPin, isNoteLocked, maskLockedNotes, locksKnown,
            handleSaveTagLayout, handleBatchSaveLayout, handleSaveSnapshot, handleLoadSnapshot, handleDeleteSnapshot
        }}>
            {children}
        </SettingsContext.Provider>
    );
};

// --- Local write-ahead buffer ---
// Every save is written to localStorage before it is sent, and removed once the server confirms it.
// Keys starting with "_" and localSavedAt are bookkeeping and never reach Firestore.
const PAGE_SESSION = window.generateShortId() + Date.now();
const SERVER_TIME_FIELDS = ['updatedAt', 'createdAt', 'lastViewed', 'trashedAt'];
const stripLocalFields = (data) => Object.fromEntries(
    Object.entries(data).filter(([k, v]) => !k.startsWith('_') && k !== 'localSavedAt' && v !== undefined)
);
// What someone a note is shared with may change. firestore.rules enforces the same list.
const GUEST_FIELDS = ['title', 'content', 'color', 'attachments'];
const keepGuestFields = (data) => Object.fromEntries(Object.entries(data).filter(([k]) => GUEST_FIELDS.includes(k)));
// What a note counts as having when a field was never set
const UNSET_VALUES = { isArchived: false, isTrashed: false, isPinned: false, tags: [], color: 'default', notebook: '', trashedAt: null };
const timeInMs = (t) => t?.toMillis?.() ?? (t?.seconds ? t.seconds * 1000 : null);
const readBuffer = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };

// --- Note Provider ---
const NoteProvider = ({ children }) => {
    const { user } = React.useContext(AuthContext);
    const { currentView, setToast, setCurrentNote, requireUnlock } = React.useContext(UIContext);
    const [allOwnedNotes, setOwnedNotes] = React.useState([]); // Every note, including trash
    const ownedNotes = React.useMemo(
        () => allOwnedNotes.filter(n => !!n.isTrashed === (currentView === 'trash')),
        [allOwnedNotes, currentView]
    );
    const [sharedNotes, setSharedNotes] = React.useState([]);
    const [loading, setLoading] = React.useState(false);
    const notesRef = React.useRef([]);
    const noteRefFor = (id) => {
        const path = notesRef.current.find(n => n.id === id)?._path; // Set on notes shared by someone else
        return path ? doc(db, path) : doc(db, 'artifacts', appId, 'users', user.uid, 'notes', id);
    };

    const isSharedWithMe = (id) => !!notesRef.current.find(n => n.id === id)?._path;

    // Pass isNew with a client-made id to create a note. Saving again with the same id is then
    // always an update, so slow or offline saves cannot create copies.
    // Undo passes editedAt (ms) to give the note back its old edit time, and so its old place in the list.
    // changeNotes passes its own "update", which sends the changes of many notes together.
    const handleSaveNote = async (noteData, silent = false, editedAt = null, update = updateDoc) => {
        if (!user) return;
        if (noteData._masked) { requireUnlock(); return; } // A locked note's stand-in must never replace the note
        const { id: givenId, isNew: markedNew, ...allFields } = noteData;
        let rest = allFields;
        if (givenId && isSharedWithMe(givenId)) {
            rest = keepGuestFields(allFields);
            const wantsMore = ['isPinned', 'isArchived', 'isTrashed', 'tags', 'reminder', 'relations'].some(f => f in allFields);
            if (Object.keys(rest).length === 0) {
                if (wantsMore) setToast({ message: "Only the note's owner can do that.", type: 'info' });
                return;
            }
        }
        const isNew = markedNew || !givenId;
        const id = givenId || window.generateNoteId();
        const payload = { ...stripLocalFields(rest), updatedAt: editedAt ? new Date(editedAt) : serverTimestamp() };

        if (isNew) {
            if (!payload.shortId) payload.shortId = window.generateShortId();
            Object.assign(payload, { isPinned: false, isArchived: false, isTrashed: false, createdAt: serverTimestamp() });
        }

        if ('reminder' in payload) payload.reminderAt = window.isReminderAhead(payload.reminder) ? window.reminderMs(payload.reminder) : null;

        // --- STEP 1: PRIORITIZE LOCAL SAVING ---
        const pendingKey = `pending_save_${id}`;
        const token = window.generateNoteId();
        const known = notesRef.current.find(n => n.id === id);
        const target = noteRefFor(id);
        const unsent = readBuffer(pendingKey); // Earlier changes the server has not confirmed yet
        // Texts the server may hold without anyone else having edited the note: what it had before,
        // plus what this device sent since. Keeps the oldest and the latest few.
        let knownContents = unsent?._known || (known ? [known.content || ''] : []);
        if (typeof unsent?.content === 'string') knownContents = [...knownContents, unsent.content];
        if (knownContents.length > 6) knownContents = [knownContents[0], ...knownContents.slice(-5)];
        const buffer = {
            _isNew: isNew,
            _path: known?._path,
            ...unsent,
            ...payload,
            id,
            localSavedAt: Date.now(),
            _editedAt: editedAt,
            _known: knownContents,
            _token: token,
            _session: PAGE_SESSION,
            _uid: user.uid
        };
        SERVER_TIME_FIELDS.forEach(field => delete buffer[field]);
        try {
            localStorage.setItem(pendingKey, JSON.stringify(buffer));
        } catch (e) { console.warn("LocalStorage full, write-ahead buffer skipped."); }

        // Update UI state immediately for responsiveness
        const localPayload = { ...payload, updatedAt: { seconds: Math.floor((editedAt || Date.now()) / 1000) } };
        setCurrentNote(prev => {
            if (!prev) return prev;
            const isSame = prev.id ? prev.id === id : (isNew && prev.shortId === payload.shortId);
            return isSame ? { ...prev, ...localPayload, id } : prev;
        });
        const applyLocal = (list) => list.map(n => n.id === id ? { ...n, ...localPayload } : n);
        setOwnedNotes(prev => (isNew && !prev.some(n => n.id === id)) ? [{ id, ...localPayload }, ...prev] : applyLocal(prev));
        setSharedNotes(applyLocal);

        // While offline the write below stays queued and does not settle, so answer now
        if (!silent && !navigator.onLine) {
            setToast({ message: "Saved on this device. It will sync when you're back online.", type: 'info' });
        }

        try {
            if (isNew) await setDoc(target, payload);
            else await update(target, payload);
            if (readBuffer(pendingKey)?._token === token) localStorage.removeItem(pendingKey);
            if (!silent) setToast({ message: "Note saved & synced", type: 'success' });
        } catch (err) {
            console.error("Firebase sync failed, note remains in local buffer:", err);
            setToast({ message: "This change is saved on this device but didn't sync.", type: 'warning' });
        }
    };

    // --- Recovery Logic for Crashes and Closed Tabs ---
    // Sends buffered changes the server never received. If the note has since been changed
    // elsewhere, both versions are kept: the buffered one becomes a separate copy.
    const recoverBuffer = async (key) => {
        const buffer = readBuffer(key);
        if (!buffer) { localStorage.removeItem(key); return; }
        if (buffer._uid && buffer._uid !== user.uid) return; // Belongs to another account on this device
        // Leave this page's own saves alone, and give other open tabs time to finish theirs
        if (buffer._session === PAGE_SESSION || Date.now() - (buffer.localSavedAt || 0) < 20000) return;

        const { id, ...rest } = buffer;
        const data = buffer._path ? keepGuestFields(rest) : stripLocalFields(rest);
        SERVER_TIME_FIELDS.forEach(field => delete data[field]);
        const hasText = !!(data.title?.trim() || data.content?.trim());
        const create = (noteId, note) => setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', noteId), {
            isPinned: false, isArchived: false, isTrashed: false, ...note,
            createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        });
        const finish = () => {
            // A save made while we were waiting replaces the buffer, so only remove the one we read
            if (readBuffer(key)?.localSavedAt === buffer.localSavedAt) localStorage.removeItem(key);
        };

        if (!id) { // Written by older versions for notes that had no id yet
            if (hasText) {
                const matches = await getDocs(query(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'), where('shortId', '==', data.shortId || '')));
                if (matches.metadata.fromCache) return;
                const alreadySaved = matches.docs.some(d => d.data().title === data.title || d.data().content === data.content);
                if (!alreadySaved) await create(window.generateNoteId(), data);
            }
            return finish();
        }

        const target = buffer._path ? doc(db, buffer._path) : doc(db, 'artifacts', appId, 'users', user.uid, 'notes', id);
        const snap = await getDoc(target);
        // Offline, or still queued for sending: keep the buffer and check again next time
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;

        if (!snap.exists()) {
            if (hasText) await create(id, { ...data, shortId: data.shortId || window.generateShortId() });
            return finish();
        }

        const server = snap.data();
        if (data.reminder === server.reminder) delete data.reminderAt; // It may have rung since
        const changed = Object.keys(data).filter(k => JSON.stringify(data[k]) !== JSON.stringify(server[k]));
        if (changed.length === 0) return finish();

        const serverMs = server.updatedAt?.toMillis?.() || 0;
        const serverUntouched = buffer._known ? buffer._known.includes(server.content || '') : serverMs <= buffer.localSavedAt;
        if (changed.includes('content') && !serverUntouched) {
            await create(window.generateNoteId(), {
                title: `${data.title || server.title || 'Untitled'} (recovered copy)`,
                content: data.content,
                tags: data.tags || server.tags || [],
                color: data.color || server.color || 'default',
                notebook: data.notebook ?? server.notebook ?? '',
                attachments: data.attachments || server.attachments || [],
                shortId: window.generateShortId()
            });
            setToast({ message: `"${data.title || server.title || 'Untitled'}" had unsynced changes. They were kept as a separate copy.`, type: 'info' });
        } else if (changed.includes('content') || serverMs <= buffer.localSavedAt) {
            const update = Object.fromEntries(changed.map(k => [k, data[k]]));
            if ('isTrashed' in update) update.trashedAt = update.isTrashed ? serverTimestamp() : null;
            await updateDoc(target, { ...update, updatedAt: serverTimestamp() });
            setToast({ message: `Synced unsaved changes to "${data.title || server.title || 'Untitled'}"`, type: 'success' });
        }
        finish();
    };

    React.useEffect(() => {
        if (!user || loading) return;
        const checkRecovery = async () => {
            const keys = Object.keys(localStorage).filter(k => k.startsWith('pending_save_') || k.startsWith('conflict_draft_'));
            for (const key of keys) {
                try { await recoverBuffer(key); }
                catch (err) { console.error("Recovery sync failed:", err); }
            }
        };
        // The second pass picks up saves from a page closed only moments ago
        const timers = [2000, 25000].map(delay => setTimeout(checkRecovery, delay));
        return () => timers.forEach(clearTimeout);
    }, [user, loading]);

    const toggleNotePin = (note) => handleSaveNote({ id: note.id, isPinned: !note.isPinned }, true);
    // Viewing is not an edit: it must not change updatedAt or touch the save buffer
    const handleViewNote = (noteId) => {
        if (!user || !noteId || isSharedWithMe(noteId)) return;
        updateDoc(noteRefFor(noteId), { lastViewed: serverTimestamp() }).catch(err => console.warn("Could not record view:", err));
    };
    // Saves changes to many notes in a few large writes. One write per note is slow for hundreds of notes.
    // Each entry of "changes" holds the first arguments of handleSaveNote.
    const saveTogether = (changes) => {
        if (changes.length === 1) return handleSaveNote(...changes[0]);
        const queue = [];
        const saves = changes.map(args => handleSaveNote(...args, (target, payload) => new Promise((resolve, reject) => queue.push({ target, payload, resolve, reject }))));
        const send = (part) => {
            const batch = writeBatch(db);
            part.forEach(q => batch.update(q.target, q.payload));
            batch.commit().then(() => part.forEach(q => q.resolve())).catch(err => {
                if (part.length === 1) { part[0].reject(err); return; }
                // One note that can't be saved, such as one deleted elsewhere, must not hold back the rest
                const half = Math.ceil(part.length / 2);
                send(part.slice(0, half));
                send(part.slice(half));
            });
        };
        for (let i = 0; i < queue.length; i += 400) send(queue.slice(i, i + 400)); // Firestore allows 500 at once
        return Promise.all(saves);
    };
    // Changes one or more notes and offers to put them all back exactly as they were.
    // changeFor(note) gives the fields to set, or null to leave that note alone. describe(count) words the message.
    // With keepsEditTime the notes keep their edit time, and so their place in the list.
    const changeNotes = (ids, changeFor, describe, { keepsEditTime = false } = {}) => {
        const changes = [], undos = [];
        let notMine = 0;
        ids.forEach(id => {
            const before = notesRef.current.find(n => n.id === id);
            const change = before && changeFor(before);
            if (!change) return;
            if (before._path && !Object.keys(change).every(k => GUEST_FIELDS.includes(k))) { notMine++; return; }
            // An edit saved a moment ago (the editor does this just before) may not be in the list yet
            const unsent = readBuffer(`pending_save_${id}`);
            const editedMs = unsent?._editedAt || unsent?.localSavedAt || timeInMs(before.updatedAt);
            const old = Object.fromEntries(Object.keys(change).map(k => [k, before[k] ?? UNSET_VALUES[k]]));
            if ('isTrashed' in change) {
                const trashedMs = timeInMs(before.trashedAt);
                old.trashedAt = before.isTrashed && trashedMs ? new Date(trashedMs) : null;
            }
            changes.push([{ id, ...change }, true, keepsEditTime ? editedMs : null]);
            undos.push([{ id, ...old }, true, editedMs]);
        });
        const leftAlone = notMine > 0 ? `${notMine} shared with you can only be changed by the owner.` : '';
        if (undos.length > 0) {
            const undo = () => { setToast(null); saveTogether(undos); };
            setToast({ message: leftAlone ? `${describe(undos.length)}. ${leftAlone}` : describe(undos.length), type: 'success', action: { label: 'Undo', onClick: undo } });
        } else if (leftAlone) {
            setToast({ message: "Only the note's owner can do that.", type: 'info' });
        }
        if (changes.length > 0) return saveTogether(changes);
    };
    // Moves a note to or from the archive or trash
    const moveNote = (id, change, message) => {
        const known = notesRef.current.find(n => n.id === id);
        if (!known || known._path) return handleSaveNote({ id, ...change }, true);
        return changeNotes([id], () => change, () => message);
    };
    const deleteNotesForever = (ids) => Promise.all(ids.filter(id => !isSharedWithMe(id)).map(id => {
        localStorage.removeItem(`pending_save_${id}`);
        return deleteDoc(noteRefFor(id));
    })).catch(err => {
        console.error("Deleting notes failed:", err);
        setToast({ message: "Some notes couldn't be deleted.", type: 'error' });
    });
    const toggleArchive = (note) => moveNote(note.id, { isArchived: !note.isArchived, isTrashed: false },
        note.isArchived ? "Note taken out of the archive" : "Note archived");
    const handleDelete = async (id, currentView, setConfirmModal) => { 
        if (!user) return; 
        if (isSharedWithMe(id)) {
            const target = noteRefFor(id);
            setConfirmModal({
                isOpen: true, title: "Remove Shared Note?", message: "It will disappear from your notes. The owner keeps it.",
                confirmText: "Remove",
                onConfirm: async () => {
                    try {
                        await updateDoc(target, { sharedWith: arrayRemove(user.email) });
                        localStorage.removeItem(`pending_save_${id}`);
                    } catch (err) {
                        console.error("Leaving shared note failed:", err);
                        setToast({ message: "The note couldn't be removed.", type: 'error' });
                    }
                }
            });
        } else if (currentView === 'trash') {
            setConfirmModal({ 
                isOpen: true, title: "Delete Forever?", message: "This note will be permanently removed.", 
                confirmText: "Delete Forever", 
                onConfirm: async () => { localStorage.removeItem(`pending_save_${id}`); try { await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', id)); } catch (err) {} } 
            }); 
        } else { 
            moveNote(id, { isTrashed: true, trashedAt: serverTimestamp() }, "Note moved to trash");
        } 
    };
    const handleRestore = (note) => handleSaveNote({ id: note.id, isTrashed: false, isArchived: false, trashedAt: null }, true);
    
    const runTrashAutoPurge = async () => {
        if (!user) return;
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        try {
            const colRef = collection(db, 'artifacts', appId, 'users', user.uid, 'notes');
            const q = query(colRef, where('isTrashed', '==', true), where('trashedAt', '<=', thirtyDaysAgo));
            const snapshot = await getDocs(q);
            
            if (snapshot.empty) return;
            
            const batch = writeBatch(db);
            snapshot.docs.forEach(docSnap => {
                batch.delete(docSnap.ref);
            });
            await batch.commit();
            console.log(`Auto-purged ${snapshot.size} notes from trash.`);
        } catch (err) {
            console.error("Trash auto-purge failed:", err);
        }
    };

    React.useEffect(() => {
        if (user) {
            // Run purge once on load
            runTrashAutoPurge();

            // ✅ HISTORY CLEANUP: Remove note history snapshots older than 24h
            const cleanupHistory = () => {
                const twentyFourHoursAgo = Date.now() - 86400000;
                let count = 0;
                Object.keys(localStorage).forEach(key => {
                    if (key.startsWith('note_history_')) {
                        try {
                            const history = JSON.parse(localStorage.getItem(key));
                            if (Array.isArray(history)) {
                                const filtered = history.filter(state => state.timestamp > twentyFourHoursAgo);
                                if (filtered.length === 0) {
                                    localStorage.removeItem(key);
                                    count++;
                                } else if (filtered.length !== history.length) {
                                    localStorage.setItem(key, JSON.stringify(filtered));
                                }
                            }
                        } catch (e) { localStorage.removeItem(key); }
                    }
                });
                if (count > 0) console.log(`[DEBUG] Cleaned up expired history for ${count} notes.`);
            };
            cleanupHistory();
        }
    }, [user]);
    
    const handleShare = async (noteId, email) => { 
        try { 
            await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', noteId), { 
                sharedWith: arrayUnion(email.toLowerCase()) // Google account addresses are lowercase, and must match exactly
            }); 
            setToast({ message: "Note shared with " + email, type: 'success' });
        } catch (err) { 
            console.error(err); 
            setToast({ message: "Failed to share note", type: 'error' });
        } 
    };

    const handleUnshare = async (noteId, email) => {
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', noteId), { sharedWith: arrayRemove(email) });
            setToast({ message: "No longer shared with " + email, type: 'success' });
        } catch (err) {
            console.error(err);
            setToast({ message: "Sharing couldn't be changed", type: 'error' });
        }
    };

    React.useEffect(() => {
        if (!user) return;
        setLoading(true);
        const colRef = collection(db, 'artifacts', appId, 'users', user.uid, 'notes');

        // Listens to every note, with no filter or ordering in the query: Firestore leaves out
        // notes that lack a filtered or ordered field, which would hide them without a trace.
        const unsubOwned = onSnapshot(colRef, (snap) => {
            const newNotes = snap.docs.map(d => {
                const n = { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) };
                // Show changes this device has saved but the server has not confirmed yet
                const local = readBuffer(`pending_save_${n.id}`);
                if (local && (!n.updatedAt || local.localSavedAt / 1000 > (n.updatedAt.seconds || 0))) {
                    return { ...n, ...stripLocalFields(local), updatedAt: { seconds: Math.floor((local._editedAt || local.localSavedAt) / 1000) } };
                }
                return n;
            });
            newNotes.sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
            setOwnedNotes(newNotes);

            // ✅ REMOVED: Syncing currentNote here was causing reverts when stale snapshots arrived.
            // currentNote is now managed strictly by optimistic updates and the Editor.

            setLoading(false);
        }, (err) => {
            console.error("Loading notes failed:", err);
            setLoading(false);
            setToast({ message: "Couldn't load your notes. Reload to try again.", type: 'error' });
        });

        const sharedQuery = query(collectionGroup(db, 'notes'), where('sharedWith', 'array-contains', user.email));
        const unsubShared = onSnapshot(sharedQuery, (snap) => {
            // _path marks notes that belong to someone else
            setSharedNotes(snap.docs
                .filter(d => !d.ref.path.startsWith(colRef.path + '/'))
                .map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }), _path: d.ref.path })));
        });

        return () => { unsubOwned(); unsubShared(); };
    }, [user]);

    const notes = React.useMemo(() => {
        // Own notes come last so that a shared note can never take the place of one.
        // A shared note in its owner's trash is out of reach here.
        const combined = [...sharedNotes.filter(n => !n.isTrashed), ...ownedNotes];
        return Array.from(new Map(combined.map(item => [item.id, item])).values());
    }, [ownedNotes, sharedNotes]);
    notesRef.current = [...allOwnedNotes, ...sharedNotes];

    // Reminders set before reminderAt existed, or through the API without a time zone
    const reminderFilledRef = React.useRef(new Set());
    React.useEffect(() => {
        allOwnedNotes.forEach(n => {
            if (n.reminderAt !== undefined || !window.isReminderAhead(n.reminder)) return;
            const key = `${n.id} ${n.reminder}`;
            if (reminderFilledRef.current.has(key)) return;
            reminderFilledRef.current.add(key);
            updateDoc(noteRefFor(n.id), { reminderAt: window.reminderMs(n.reminder) }).catch(err => console.error("Reminder not scheduled:", err));
        });
    }, [allOwnedNotes]);

    const toggleMarkdownCheck = (noteId, lineIndex) => {
        const note = notes.find(n => n.id === noteId);
        if (!note?.content) return;
        const lines = note.content.split('\n');
        if (lineIndex < 0 || lineIndex >= lines.length) return;
        const taskRegex = /^(\s*)-\s\[([xX\s]?)\]/;
        const match = lines[lineIndex].match(taskRegex);
        if (match) {
            const indent = match[1].length;
            const isChecking = (match[2] || '').toLowerCase() !== 'x';
            const newState = isChecking ? 'x' : ' ';
            lines[lineIndex] = lines[lineIndex].replace(taskRegex, `${match[1]}- [${newState}]`);
            
            // Inherited completion for children
            for (let i = lineIndex + 1; i < lines.length; i++) {
                const childMatch = lines[i].match(taskRegex);
                if (!childMatch) {
                    // Stop if we hit a non-task line with same or less indent
                    const lineIndentMatch = lines[i].match(/^(\s*)/);
                    const lineIndent = lineIndentMatch ? lineIndentMatch[1].length : 0;
                    if (lineIndent <= indent && lines[i].trim() !== '') break;
                    continue;
                }
                const childIndent = childMatch[1].length;
                if (childIndent <= indent) break;
                lines[i] = lines[i].replace(taskRegex, `${childMatch[1]}- [${newState}]`);
            }
            
            handleSaveNote({ id: noteId, content: lines.join('\n') }, true);
        }
    };
    const handleDeleteCheckItem = (noteId, lineIndex) => { 
        const note = notes.find(n => n.id === noteId); 
        if (!note?.content) return; 
        const lines = note.content.split('\n'); 
        if (lineIndex < 0 || lineIndex >= lines.length) return; 
        lines.splice(lineIndex, 1); 
        handleSaveNote({ id: noteId, content: lines.join('\n') }, true);
    };
    const addTagToNote = (noteId, tagLabel) => { 
        const note = notes.find(n => n.id === noteId); 
        if (note && !note.tags?.includes(tagLabel.toLowerCase())) { 
            handleSaveNote({ id: noteId, tags: [...(note.tags || []), tagLabel.toLowerCase()] }, true);
        } 
    };
    const handleColorChange = (noteId, colorKey) => handleSaveNote({ id: noteId, color: colorKey }, true);

    // Notes can be missing a title, text or tags
    const noteAsText = (note) => [note.title, note.content, note.tags?.length ? `Tags: ${note.tags.join(', ')}` : ''].filter(Boolean).join('\n\n');
    const noteAsHtml = (note) => {
        const escape = (text) => (text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escape(note.title || 'Note')}</title></head><body>${note.title ? `<h1>${escape(note.title)}</h1>` : ''}<p>${escape(note.content).replace(/\n/g, '<br>')}</p></body></html>`;
    };

    const handleEmail = async (note) => {
        const subject = encodeURIComponent(note.title || 'Note'), body = encodeURIComponent(noteAsText(note));
        // Phones open their own email app. Gmail's compose page is made for computers.
        if (/Android|iPhone|iPad/i.test(navigator.userAgent)) return window.open(`mailto:?subject=${subject}&body=${body}`, '_self');
        const compose = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}`;
        if (body.length <= 6000) return window.open(`${compose}&body=${body}`, '_blank');
        // Too long to pass along in a web address
        try {
            await navigator.clipboard.writeText(noteAsText(note));
            window.open(compose, '_blank');
            setToast({ message: "This note is too long to fill in. It's copied, so paste it into the email.", type: 'info' });
        } catch (err) {
            console.error('Copying the note failed:', err);
            setToast({ message: 'This note is too long to email this way. Try Download for Docs.', type: 'error' });
        }
    };
    const handleSMS = (note) => window.open(`sms:?body=${encodeURIComponent([note.title, note.content].filter(Boolean).join(': '))}`, '_self');
    const handleDocDownload = (note) => {
        const url = URL.createObjectURL(new Blob([noteAsHtml(note)], { type: 'text/html' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(note.title || 'Note').replace(/[^\p{L}\p{N}]+/gu, '_')}.html`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    };
    const handleCopyForDocs = (note) => { try { navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([`<h1>${note.title}</h1><p>${note.content.replace(/\n/g, '<br>')}</p>`], { type: 'text/html' }), 'text/plain': new Blob([`${note.title}\n\n${note.content}`], { type: 'text/plain' }) })]); } catch (err) { navigator.clipboard.writeText(`${note.title}\n\n${note.content}`); } };
    const handleDriveSave = async (note) => {
        try {
            const provider = new GoogleAuthProvider();
            provider.addScope('https://www.googleapis.com/auth/drive.file');
            // Confirms the signed-in account. Signing in again could switch KeepIt to another account's notes.
            const result = await reauthenticateWithPopup(auth.currentUser, provider);
            const boundary = `keepit-${window.generateShortId()}${Date.now()}`;
            const part = (type, text) => `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${text}\r\n`;
            const body = part('application/json', JSON.stringify({ name: `${note.title || 'Note'}.html`, mimeType: 'text/html' })) + part('text/html', noteAsHtml(note)) + `--${boundary}--`;
            const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Authorization': `Bearer ${GoogleAuthProvider.credentialFromResult(result).accessToken}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
            if (!response.ok) throw new Error(`Drive upload returned ${response.status}`);
            setToast({ message: "Saved to Drive!", type: 'success' });
        } catch (err) {
            if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
            console.error('Saving to Drive failed:', err);
            setToast({ message: err.code === 'auth/user-mismatch' ? 'Choose the Google account you use for KeepIt.' : "The note couldn't be saved to Drive.", type: 'error' });
        }
    };

    const handleImportNotes = async (importedData, strategy) => {
        if (!user || !importedData.notes) return;
        const importedNotes = importedData.notes;
        let count = 0;

        // Compare against every saved note, not just the ones in the current view
        let existing;
        try {
            const snap = await getDocs(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'));
            if (snap.metadata.fromCache) throw new Error('offline');
            existing = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (err) {
            console.error("Import could not read existing notes:", err);
            setToast({ message: "Import needs an internet connection. Nothing was changed.", type: 'error' });
            return;
        }
        // Backup files hold timestamps as plain { seconds } objects
        const toDate = (value) => typeof value?.seconds === 'number' ? new Date(value.seconds * 1000) : value;
        const CHUNK_SIZE = 450; // Firestore limit is 500
        
        // Helper to check for shortId uniqueness
        const getUniqueShortId = (desiredId, currentNotes, usedInThisImport) => {
            let candidate = desiredId || window.generateShortId();
            while (currentNotes.some(n => n.shortId === candidate) || usedInThisImport.has(candidate)) {
                candidate = window.generateShortId();
            }
            return candidate;
        };

        const usedInThisImport = new Set();

        for (let i = 0; i < importedNotes.length; i += CHUNK_SIZE) {
            const chunk = importedNotes.slice(i, i + CHUNK_SIZE);
            const batch = writeBatch(db);

            for (const note of chunk) {
                const existingNote = existing.find(n => n.id === note.id);
                const { id, ...data } = note;
                const payload = { ...data };
                if (payload.updatedAt) delete payload.updatedAt;
                payload.updatedAt = serverTimestamp();
                if (payload.createdAt) payload.createdAt = toDate(payload.createdAt);
                if (payload.lastViewed) payload.lastViewed = toDate(payload.lastViewed);
                // Restored trash gets a fresh 30 days, or the clean-up would delete it straight away
                payload.isTrashed = !!payload.isTrashed;
                payload.trashedAt = payload.isTrashed ? serverTimestamp() : null;

                if (existingNote) {
                    if (strategy === 'overwrite') {
                        // Keep the imported shortId if it's not clashing with ANOTHER note
                        const otherNoteWithSameShortId = existing.find(n => n.shortId === payload.shortId && n.id !== id);
                        if (otherNoteWithSameShortId) {
                            payload.shortId = getUniqueShortId(payload.shortId, existing, usedInThisImport);
                        }
                        batch.set(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', id), payload, { merge: true });
                        usedInThisImport.add(payload.shortId);
                        count++;
                    } else if (strategy === 'duplicate') {
                        const newRef = doc(collection(db, 'artifacts', appId, 'users', user.uid, 'notes'));
                        payload.shortId = getUniqueShortId(payload.shortId, existing, usedInThisImport);
                        batch.set(newRef, { ...payload, createdAt: serverTimestamp() });
                        usedInThisImport.add(payload.shortId);
                        count++;
                    }
                } else {
                    const targetId = id || doc(collection(db, 'artifacts', appId, 'users', user.uid, 'notes')).id;
                    payload.shortId = getUniqueShortId(payload.shortId, existing, usedInThisImport);
                    batch.set(doc(db, 'artifacts', appId, 'users', user.uid, 'notes', targetId), { ...payload, createdAt: payload.createdAt || serverTimestamp() });
                    usedInThisImport.add(payload.shortId);
                    count++;
                }
            }

            try {
                await batch.commit();
            } catch (err) {
                console.error("Batch commit failed:", err);
                setToast({ message: "Import partially failed. See console.", type: 'error' });
                return;
            }
        }

        setToast({ message: `Successfully imported ${count} notes.`, type: 'success' });
    };

    return (
        <NoteContext.Provider value={{ 
            notes, loading, handleSaveNote, changeNotes, deleteNotesForever,
            toggleNotePin, toggleArchive, handleDelete, handleRestore, handleViewNote,
            toggleMarkdownCheck, handleDeleteCheckItem, addTagToNote, handleColorChange,
            handleEmail, handleSMS, handleDocDownload, handleCopyForDocs, handleDriveSave, handleShare, handleUnshare,
            handleImportNotes
        }}>
            {children}
        </NoteContext.Provider>
    );
};

// --- Smart Brain Provider ---
const SmartContext = React.createContext();
const SmartProvider = ({ children }) => {
    const { user } = React.useContext(AuthContext);
    const [aiProvider, setAiProvider] = React.useState(() => localStorage.getItem('aiProvider') || 'ollama'); // 'ollama', 'cloud', 'disabled'
    
    // Ollama Config
    const [ollamaUrl, setOllamaUrl] = React.useState(() => localStorage.getItem('ollamaUrl') || 'http://localhost:11434');
    const [ollamaEmbedModel, setOllamaEmbedModel] = React.useState(() => localStorage.getItem('ollamaEmbedModel') || 'nomic-embed-text');
    const [ollamaChatModel, setOllamaChatModel] = React.useState(() => localStorage.getItem('ollamaChatModel') || 'llama3');
    const [ollamaVisionModel, setOllamaVisionModel] = React.useState(() => localStorage.getItem('ollamaVisionModel') || 'llava');

    // Cloud Config
    const [openAiKey, setOpenAiKey] = React.useState(() => localStorage.getItem('openAiKey') || '');
    const [geminiKey, setGeminiKey] = React.useState(() => localStorage.getItem('geminiKey') || '');

    // Feature Toggles
    const [isSemanticSearchEnabled, setIsSemanticSearchEnabled] = React.useState(() => localStorage.getItem('isSemanticSearchEnabled') !== 'false');
    const [isAutoTaggingEnabled, setIsAutoTaggingEnabled] = React.useState(() => localStorage.getItem('isAutoTaggingEnabled') !== 'false');
    const [isOcrEnabled, setIsOcrEnabled] = React.useState(() => localStorage.getItem('isOcrEnabled') !== 'false');

    const [ollamaStatus, setOllamaStatus] = React.useState('unknown'); // 'unknown', 'online', 'offline'
    const [vectorDb, setVectorDb] = React.useState(null);
    const [embeddingQueue, setEmbeddingQueue] = React.useState([]);
    const [isEmbedding, setIsEmbedding] = React.useState(false);
    const [isOcrProcessing, setIsOcrProcessing] = React.useState(false);

    const extractTextFromImage = React.useCallback(async (imageUrl) => {
        if (!isOcrEnabled) return null;
        setIsOcrProcessing(true);

        // 1. Try Ollama Vision (if vision model configured)
        if (aiProvider === 'ollama' && ollamaStatus === 'online' && ollamaVisionModel) {
            try {
                // Fetch image and convert to base64
                const imgRes = await fetch(imageUrl);
                const blob = await imgRes.blob();
                const base64 = await new Promise(r => {
                    const reader = new FileReader();
                    reader.onloadend = () => r(reader.result.split(',')[1]);
                    reader.readAsDataURL(blob);
                });

                const res = await fetch(`${ollamaUrl}/api/generate`, {
                    method: 'POST',
                    body: JSON.stringify({
                        model: ollamaVisionModel,
                        prompt: "Describe this image and extract any text you see in it. Return just the text content if possible.",
                        images: [base64],
                        stream: false
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    setIsOcrProcessing(false);
                    return data.response;
                }
            } catch (e) { console.warn("Ollama vision failed, falling back to Tesseract:", e); }
        }

        // 2. Fallback to Tesseract.js
        try {
            const { data: { text } } = await Tesseract.recognize(imageUrl, 'eng');
            setIsOcrProcessing(false);
            return text;
        } catch (e) {
            console.error("Tesseract OCR failed:", e);
        }

        setIsOcrProcessing(false);
        return null;
    }, [aiProvider, ollamaUrl, ollamaVisionModel, ollamaStatus, isOcrEnabled]);

    const getEmbedding = React.useCallback(async (text) => {
        const tryOllama = async () => {
            if (ollamaStatus !== 'online') return null;
            try {
                let res = await fetch(`${ollamaUrl}/api/embed`, {
                    method: 'POST',
                    body: JSON.stringify({ model: ollamaEmbedModel, input: text })
                });
                if (res.status === 404) {
                    res = await fetch(`${ollamaUrl}/api/embeddings`, {
                        method: 'POST',
                        body: JSON.stringify({ model: ollamaEmbedModel, prompt: text })
                    });
                }
                if (res.ok) {
                    const data = await res.json();
                    return data.embeddings ? data.embeddings[0] : data.embedding;
                }
            } catch (e) { console.error("Ollama embedding failed:", e); }
            return null;
        };

        const tryCloud = async () => {
            // Try OpenAI
            if (openAiKey) {
                try {
                    const res = await fetch('https://api.openai.com/v1/embeddings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${openAiKey}` },
                        body: JSON.stringify({ model: 'text-embedding-3-small', input: text })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        return data.data[0].embedding;
                    }
                } catch (e) { console.error("OpenAI embedding failed:", e); }
            }
            // Try Gemini
            if (geminiKey) {
                try {
                    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${geminiKey}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ content: { parts: [{ text }] } })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        return data.embedding.values;
                    }
                } catch (e) { console.error("Gemini embedding failed:", e); }
            }
            return null;
        };

        if (aiProvider === 'ollama') {
            const vec = await tryOllama();
            if (vec) return vec;
            // Auto-fallback to cloud if Ollama failed/offline
            return await tryCloud();
        } else if (aiProvider === 'cloud') {
            return await tryCloud();
        }
        return null;
    }, [aiProvider, ollamaUrl, ollamaEmbedModel, ollamaStatus, openAiKey, geminiKey]);

    const cosineSimilarity = (vecA, vecB) => {
        if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
        let dotProduct = 0, mA = 0, mB = 0;
        for (let i = 0; i < vecA.length; i++) {
            dotProduct += vecA[i] * vecB[i];
            mA += vecA[i] * vecA[i];
            mB += vecB[i] * vecB[i];
        }
        mA = Math.sqrt(mA);
        mB = Math.sqrt(mB);
        if (mA === 0 || mB === 0) return 0;
        return dotProduct / (mA * mB);
    };

    const semanticSearch = React.useCallback(async (queryText, limit = 20) => {
        if (!isSemanticSearchEnabled || !vectorDb) return [];
        const queryVec = await getEmbedding(queryText);
        if (!queryVec) return [];

        return new Promise((resolve) => {
            try {
                const transaction = vectorDb.transaction(['vectors'], 'readonly');
                const store = transaction.objectStore('vectors');
                const request = store.getAll();
                request.onsuccess = (e) => {
                    const allVectors = e.target.result;
                    const scores = allVectors.map(v => ({
                        noteId: v.noteId,
                        score: cosineSimilarity(queryVec, v.vector)
                    }));
                    scores.sort((a, b) => b.score - a.score);
                    resolve(scores.slice(0, limit));
                };
                request.onerror = () => resolve([]);
            } catch (e) {
                console.error("Semantic search transaction failed:", e);
                resolve([]);
            }
        });
    }, [isSemanticSearchEnabled, vectorDb, getEmbedding]);

    const suggestTags = React.useCallback(async (noteContent, knownTags) => {
        const prompt = `You are a helpful assistant that suggests tags for a note.
Given the note content and a list of existing tags, suggest between 1-5 tags that fit the note.
Prefer using existing tags if they fit. Return ONLY a JSON array of strings.

Note Content: "${noteContent.substring(0, 2000)}"
Existing Tags: [${knownTags.join(', ')}]
Suggested Tags:`;

        const tryOllama = async () => {
            if (ollamaStatus !== 'online') return null;
            try {
                const res = await fetch(`${ollamaUrl}/api/generate`, {
                    method: 'POST',
                    body: JSON.stringify({ 
                        model: ollamaChatModel, 
                        prompt, 
                        stream: false,
                        format: 'json'
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    const text = data.response;
                    const match = text.match(/\[.*\]/s);
                    return match ? JSON.parse(match[0]) : null;
                }
            } catch (e) { console.error("Ollama auto-tag failed:", e); }
            return null;
        };

        const tryCloud = async () => {
            if (openAiKey) {
                try {
                    const res = await fetch('https://api.openai.com/v1/chat/completions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${openAiKey}` },
                        body: JSON.stringify({ 
                            model: 'gpt-3.5-turbo', 
                            messages: [{ role: 'user', content: prompt }],
                            response_format: { type: 'json_object' }
                        })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        const content = JSON.parse(data.choices[0].message.content);
                        const tags = content.tags || content.suggested_tags || Object.values(content)[0];
                        return Array.isArray(tags) ? tags : null;
                    }
                } catch (e) { console.error("OpenAI auto-tag failed:", e); }
            }
            if (geminiKey) {
                try {
                    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt + " Output must be valid JSON array." }] }],
                            generationConfig: { response_mime_type: "application/json" }
                        })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        const text = data.candidates[0].content.parts[0].text;
                        const parsed = JSON.parse(text);
                        return Array.isArray(parsed) ? parsed : (parsed.tags || null);
                    }
                } catch (e) { console.error("Gemini auto-tag failed:", e); }
            }
            return null;
        };

        if (aiProvider === 'ollama') {
            const tags = await tryOllama();
            if (tags) return tags;
            return (await tryCloud()) || [];
        } else if (aiProvider === 'cloud') {
            return (await tryCloud()) || [];
        }
        return [];
    }, [aiProvider, ollamaUrl, ollamaChatModel, ollamaStatus, openAiKey, geminiKey]);

    // Background processing of notes for embeddings
    React.useEffect(() => {
        if (!isSemanticSearchEnabled || !vectorDb || isEmbedding || aiProvider === 'disabled') return;
        
        const processQueue = async () => {
            if (embeddingQueue.length === 0) return;
            setIsEmbedding(true);
            const task = embeddingQueue[0];
            
            // Check if we already have a fresh embedding
            const existing = await new Promise(r => {
                const req = vectorDb.transaction(['vectors'], 'readonly').objectStore('vectors').get(task.id);
                req.onsuccess = (e) => r(e.target.result);
                req.onerror = () => r(null);
            });

            if (existing && existing.hash === task.hash) {
                setEmbeddingQueue(prev => prev.slice(1));
                setIsEmbedding(false);
                return;
            }

            const vector = await getEmbedding(`${task.title}\n${task.content}`);
            if (vector) {
                const tx = vectorDb.transaction(['vectors'], 'readwrite');
                tx.objectStore('vectors').put({ noteId: task.id, vector, hash: task.hash, updatedAt: Date.now() });
            }
            
            setEmbeddingQueue(prev => prev.slice(1));
            setIsEmbedding(false);
        };

        const timer = setTimeout(processQueue, 1000); // 1s throttle between requests
        return () => clearTimeout(timer);
    }, [isSemanticSearchEnabled, vectorDb, embeddingQueue, isEmbedding, getEmbedding, aiProvider]);

    const initVectorDb = React.useCallback(() => {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('KeepItVectors', 1);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('vectors')) {
                    db.createObjectStore('vectors', { keyPath: 'noteId' });
                }
            };
            request.onsuccess = (e) => {
                setVectorDb(e.target.result);
                resolve(e.target.result);
            };
            request.onerror = (e) => reject(e.target.error);
        });
    }, []);

    React.useEffect(() => {
        initVectorDb().catch(console.error);
    }, [initVectorDb]);

    const checkOllama = React.useCallback(async (url = ollamaUrl) => {
        try {
            const res = await fetch(`${url}/api/tags`, { method: 'GET' });
            if (res.ok) {
                setOllamaStatus('online');
                return true;
            }
        } catch (e) {
            console.warn("Ollama connectivity check failed:", e);
        }
        setOllamaStatus('offline');
        return false;
    }, [ollamaUrl]);

    React.useEffect(() => {
        if (aiProvider === 'ollama') checkOllama();
    }, [aiProvider, ollamaUrl, checkOllama]);

    const isSyncingFromServer = React.useRef(false);

    // 1. Sync FROM server
    React.useEffect(() => {
        if (!user) return;
        const smartRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'smart');
        const unsub = onSnapshot(smartRef, (docSnap) => {
            if (docSnap.exists()) {
                isSyncingFromServer.current = true;
                const data = docSnap.data();
                if (data.aiProvider) setAiProvider(data.aiProvider);
                if (data.ollamaUrl) setOllamaUrl(data.ollamaUrl);
                if (data.ollamaEmbedModel) setOllamaEmbedModel(data.ollamaEmbedModel);
                if (data.ollamaChatModel) setOllamaChatModel(data.ollamaChatModel);
                if (data.ollamaVisionModel) setOllamaVisionModel(data.ollamaVisionModel);
                if (data.openAiKey) setOpenAiKey(data.openAiKey);
                if (data.geminiKey) setGeminiKey(data.geminiKey);
                if (data.isSemanticSearchEnabled !== undefined) setIsSemanticSearchEnabled(data.isSemanticSearchEnabled);
                if (data.isAutoTaggingEnabled !== undefined) setIsAutoTaggingEnabled(data.isAutoTaggingEnabled);
                if (data.isOcrEnabled !== undefined) setIsOcrEnabled(data.isOcrEnabled);
                setTimeout(() => { isSyncingFromServer.current = false; }, 100);
            }
        });
        return () => unsub();
    }, [user]);

    // 2. Sync TO server & localStorage
    React.useEffect(() => {
        if (!user || isSyncingFromServer.current) return;
        const timer = setTimeout(() => {
            localStorage.setItem('aiProvider', aiProvider);
            localStorage.setItem('ollamaUrl', ollamaUrl);
            localStorage.setItem('ollamaEmbedModel', ollamaEmbedModel);
            localStorage.setItem('ollamaChatModel', ollamaChatModel);
            localStorage.setItem('ollamaVisionModel', ollamaVisionModel);
            localStorage.setItem('openAiKey', openAiKey);
            localStorage.setItem('geminiKey', geminiKey);
            localStorage.setItem('isSemanticSearchEnabled', isSemanticSearchEnabled);
            localStorage.setItem('isAutoTaggingEnabled', isAutoTaggingEnabled);
            localStorage.setItem('isOcrEnabled', isOcrEnabled);

            const smartRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'smart');
            setDoc(smartRef, {
                aiProvider, ollamaUrl, ollamaEmbedModel, ollamaChatModel, ollamaVisionModel,
                openAiKey, geminiKey, isSemanticSearchEnabled, isAutoTaggingEnabled, isOcrEnabled
            }, { merge: true }).catch(console.error);
        }, 500);
        return () => clearTimeout(timer);
    }, [user, aiProvider, ollamaUrl, ollamaEmbedModel, ollamaChatModel, ollamaVisionModel, openAiKey, geminiKey, isSemanticSearchEnabled, isAutoTaggingEnabled, isOcrEnabled]);

    return (
        <SmartContext.Provider value={{
            aiProvider, setAiProvider,
            ollamaUrl, setOllamaUrl,
            ollamaEmbedModel, setOllamaEmbedModel,
            ollamaChatModel, setOllamaChatModel,
            ollamaVisionModel, setOllamaVisionModel,
            openAiKey, setOpenAiKey,
            geminiKey, setGeminiKey,
            isSemanticSearchEnabled, setIsSemanticSearchEnabled,
            isAutoTaggingEnabled, setIsAutoTaggingEnabled,
            isOcrEnabled, setIsOcrEnabled,
            ollamaStatus, checkOllama,
            setEmbeddingQueue, semanticSearch, isEmbedding, suggestTags,
            extractTextFromImage, isOcrProcessing
        }}>
            {children}
        </SmartContext.Provider>
    );
};

window.AuthProvider = AuthProvider;
window.SettingsProvider = SettingsProvider;
window.NoteProvider = NoteProvider;
window.UIProvider = UIProvider;
window.SmartProvider = SmartProvider;
window.useAuth = () => React.useContext(AuthContext);
window.useSettings = () => React.useContext(SettingsContext);
window.useNotes = () => React.useContext(NoteContext);
window.useUI = () => React.useContext(UIContext);
window.useSmart = () => React.useContext(SmartContext);