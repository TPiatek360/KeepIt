package com.tpiatek360.keepit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.ServiceInfo;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;
import android.support.customtabs.ICustomTabsCallback;

import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import com.google.androidbrowserhelper.trusted.DelegationService;
import com.google.androidbrowserhelper.trusted.FocusActivity;
import com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity;
import com.google.androidbrowserhelper.trusted.NotificationPermissionRequestActivity;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowPackageManager;

/** Runs the whole start-up against a stand-in for Chrome, up to the moment Chrome is opened. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {26, 30, 34, 35, 36, 37})
public class StartupTest {
    private static final String CHROME = "com.android.chrome";
    private static final String CUSTOM_TABS = "android.support.customtabs.action.CustomTabsService";
    private final Application app = RuntimeEnvironment.getApplication();

    /** Answers yes to every request, as Chrome does. */
    private static class FakeCustomTabsService extends Binder {
        IBinder sessionCallback;

        FakeCustomTabsService() {
            attachInterface(null, "a stand-in");
        }

        @Override
        protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) {
            if (code == INTERFACE_TRANSACTION) return true;
            data.enforceInterface("android.support.customtabs.ICustomTabsService");
            if (sessionCallback == null && (code == FIRST_CALL_TRANSACTION + 2 || code == FIRST_CALL_TRANSACTION + 9)) {
                sessionCallback = data.readStrongBinder();
            }
            if (reply != null) {
                reply.writeNoException();
                reply.writeInt(1);
            }
            return true;
        }
    }

    private FakeCustomTabsService installChrome() throws Exception {
        ShadowPackageManager pm = shadowOf(app.getPackageManager());
        PackageInfo info = new PackageInfo();
        info.packageName = CHROME;
        info.versionCode = 700000000;
        info.versionName = "143.0.0.0";
        info.applicationInfo = new ApplicationInfo();
        info.applicationInfo.packageName = CHROME;
        info.applicationInfo.enabled = true;
        info.signatures = new Signature[] {new Signature("abcd")};
        if (Build.VERSION.SDK_INT >= 28) {
            info.signingInfo = Shadow.newInstanceOf(SigningInfo.class);
            shadowOf(info.signingInfo).setSignatures(info.signatures);
        }
        pm.installPackage(info);

        ComponentName main = new ComponentName(CHROME, CHROME + ".Main");
        ActivityInfo activity = pm.addActivityIfNotPresent(main);
        activity.exported = true;
        for (String scheme : new String[] {"http", "https"}) {
            IntentFilter browse = new IntentFilter(Intent.ACTION_VIEW);
            browse.addCategory(Intent.CATEGORY_DEFAULT);
            browse.addCategory(Intent.CATEGORY_BROWSABLE);
            browse.addDataScheme(scheme);
            pm.addIntentFilterForActivity(main, browse);
        }
        ComponentName tabs = new ComponentName(CHROME, CHROME + ".Tabs");
        ServiceInfo service = pm.addServiceIfNotPresent(tabs);
        service.exported = true;
        IntentFilter filter = new IntentFilter(CUSTOM_TABS);
        filter.addCategory("androidx.browser.trusted.category.TrustedWebActivities");
        filter.addCategory("androidx.browser.trusted.category.LaunchSiteSettings");
        pm.addIntentFilterForService(tabs, filter);

        FakeCustomTabsService binder = new FakeCustomTabsService();
        shadowOf(app).setComponentNameAndServiceForBindService(tabs, binder);
        return binder;
    }

    private Intent start(Intent intent) {
        intent.setClass(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class, intent).setup();
        shadowOf(Looper.getMainLooper()).idle();
        Intent opened = shadowOf(app).getNextStartedActivity();
        c.destroy();
        return opened;
    }

    @Test
    public void opensTheSiteInChrome() throws Exception {
        installChrome();
        Intent opened = start(new Intent(Intent.ACTION_MAIN));
        assertNotNull(opened);
        assertEquals(CHROME, opened.getPackage());
        assertEquals("https://test-6826a.web.app/", opened.getDataString());
        assertTrue(opened.getBooleanExtra(
                "android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY", false));
    }

    @Test
    public void staysOpenWhenChromeReportsAProblem() throws Exception {
        FakeCustomTabsService chrome = installChrome();
        start(new Intent(Intent.ACTION_MAIN));
        assertNotNull(chrome.sessionCallback);
        Bundle problem = new Bundle();
        problem.putString("crash_reason", "Digital asset links verification failed");
        ICustomTabsCallback.Stub.asInterface(chrome.sessionCallback)
                .extraCallbackWithResult("quality_enforcement.crash", problem);
        shadowOf(Looper.getMainLooper()).idle(); // The library throws here unless told otherwise
    }

    @Test
    public void handsSharedPicturesToChrome() throws Exception {
        installChrome();
        Uri photo = Uri.parse("content://photos/1");
        app.grantUriPermission(app.getPackageName(), photo, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent opened = start(new Intent(Intent.ACTION_SEND).setType("image/jpeg")
                .putExtra(Intent.EXTRA_STREAM, photo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        assertEquals("https://test-6826a.web.app/", opened.getDataString());
        assertNotNull(opened.getBundleExtra(TrustedWebActivityIntentBuilder.EXTRA_SHARE_DATA));
        assertNotNull(opened.getBundleExtra(TrustedWebActivityIntentBuilder.EXTRA_SHARE_TARGET));
    }

    /** Android refuses to start the app without the first one; the simulation does not notice. */
    @Test
    public void theLibrarysScreensAreDeclared() throws Exception {
        for (Class<?> screen : new Class<?>[] {ManageDataLauncherActivity.class, FocusActivity.class,
                NotificationPermissionRequestActivity.class}) {
            assertNotNull(app.getPackageManager().getActivityInfo(new ComponentName(app, screen), 0));
        }
    }

    @Test
    public void notificationServiceStarts() {
        assertNotNull(Robolectric.buildService(DelegationService.class).create().get().onBind(new Intent()));
    }
}
