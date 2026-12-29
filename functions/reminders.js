// Sends the reminders that are due. A note's reminderAt (milliseconds, set by the app) is the moment
// to ring. It is emptied once the reminder has been sent, so each one goes out once.
const LATE_LIMIT = 24 * 60 * 60 * 1000; // After a day without a device to send to, give up

const reminderTitle = (note, lockedTags) => {
    // The notification shows on the lock screen, so it must not give away a locked note
    if ((note.tags || []).some(tag => lockedTags.includes(tag))) return "Locked note";
    const firstLine = (note.content || "").split("\n")
        .map(line => line.replace(/^\s*(?:#+\s+|>\s+|(?:[-*]|\d+\.)\s+(?:\[[ xX]?\]\s*)?)/, "").trim()).find(Boolean);
    return ((note.title || "").trim() || firstLine || "Untitled note").slice(0, 120);
};

const sendDueReminders = async ({ db, messaging, appId, now = Date.now() }) => {
    const due = await db.collectionGroup("notes").where("reminderAt", "<=", now).orderBy("reminderAt").limit(200).get();

    const users = new Map();
    const loadUser = (userRef) => {
        if (!users.has(userRef.path)) users.set(userRef.path, Promise.all([
            userRef.collection("fcm_tokens").get(),
            userRef.collection("settings").doc("general").get()
        ]).then(([devices, settings]) => ({
            devices: devices.docs.filter(d => d.data().token),
            lockedTags: settings.data()?.lockedTags || []
        })));
        return users.get(userRef.path);
    };
    // Leaves the note alone if the reminder was moved in the meantime
    const markDone = (ref, reminderAt) => db.runTransaction(async (t) => {
        const latest = await t.get(ref);
        if (latest.exists && latest.data().reminderAt === reminderAt) t.update(ref, { reminderAt: null });
    });

    let sent = 0;
    for (const doc of due.docs) {
        const userRef = doc.ref.parent.parent;
        if (userRef?.parent.path !== `artifacts/${appId}/users`) continue;
        try {
            const note = doc.data();
            if (note.isTrashed || now - note.reminderAt > LATE_LIMIT) {
                await markDone(doc.ref, note.reminderAt);
                continue;
            }
            const { devices, lockedTags } = await loadUser(userRef);
            if (devices.length === 0) continue; // Goes out as soon as a device is turned on

            const { responses } = await messaging.sendEach(devices.map(device => ({
                token: device.data().token,
                // Only data: the app's service worker (sw.js) builds the notification
                data: {
                    type: "reminder",
                    noteId: doc.id,
                    title: reminderTitle(note, lockedTags),
                    reminderAt: String(note.reminderAt)
                },
                webpush: { headers: { Urgency: "high", TTL: "86400" } }
            })));
            await Promise.all(responses.map((r, i) => {
                if (r.success) return null;
                console.error("Reminder not delivered to a device:", r.error?.code);
                const isGone = r.error?.code === "messaging/registration-token-not-registered";
                return isGone ? devices[i].ref.delete() : null;
            }));
            // If no device could be reached, the next run tries again
            if (responses.some(r => r.success)) {
                sent++;
                await markDone(doc.ref, note.reminderAt);
            }
        } catch (err) {
            console.error("Reminder failed, trying again on the next run:", err); // The others still go out
        }
    }
    return sent;
};

module.exports = { sendDueReminders, reminderTitle };
