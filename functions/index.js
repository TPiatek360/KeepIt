const { setGlobalOptions } = require("firebase-functions");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { createApiApp } = require("./api");
const { sendDueReminders } = require("./reminders");

setGlobalOptions({ maxInstances: 10 });

admin.initializeApp();

// Configuration
const APP_ID = process.env.APP_ID || "keepit-local";

// 1. Reminders: looks every minute for the ones that are due and sends them to the user's devices.
// Needs the reminderAt index in firestore.indexes.json.
exports.sendReminders = onSchedule({ schedule: "* * * * *", maxInstances: 1, timeoutSeconds: 50 }, async () => {
    await sendDueReminders({ db: admin.firestore(), messaging: admin.messaging(), appId: APP_ID });
});

// 2. KeepIt REST API Endpoint
const apiApp = createApiApp(admin, { APP_ID });
exports.api = onRequest({ cors: true, maxInstances: 10 }, apiApp);
