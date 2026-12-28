package com.tpiatek360.keepit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import com.google.androidbrowserhelper.trusted.SharingUtils;

import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

import java.util.ArrayList;
import java.util.Arrays;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class MainActivityTest {
    private static final String SITE = "https://test-6826a.web.app/";
    private final Context context = RuntimeEnvironment.getApplication();

    private ActivityController<MainActivity> controller;

    private MainActivity open(Intent intent) {
        intent.setClass(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        controller = Robolectric.buildActivity(MainActivity.class, intent).create();
        return controller.get();
    }

    // The library counts open launchers, also between tests, and skips a start while one is open
    @After
    public void close() {
        if (controller != null) controller.destroy();
    }

    private boolean isInShareMenu(String action, String type) {
        Intent share = new Intent(action).setType(type).setPackage(context.getPackageName())
                .addCategory(Intent.CATEGORY_DEFAULT);
        return !context.getPackageManager().queryIntentActivities(share, 0).isEmpty();
    }

    @Test
    public void appearsInShareMenuForTextAndPictures() {
        assertTrue(isInShareMenu(Intent.ACTION_SEND, "text/plain"));
        assertTrue(isInShareMenu(Intent.ACTION_SEND, "image/jpeg"));
        assertTrue(isInShareMenu(Intent.ACTION_SEND_MULTIPLE, "image/png"));
        assertFalse(isInShareMenu(Intent.ACTION_SEND, "application/pdf"));
    }

    @Test
    public void normalStartOpensTheSite() {
        assertEquals(SITE, open(new Intent(Intent.ACTION_MAIN)).getLaunchingUrl().toString());
    }

    @Test
    public void sharedLinkGoesIntoTheAddressUnharmed() {
        String link = "Look: https://ex.com/a?b=1&c=ü#top\nsecond line";
        Uri url = open(new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, link).putExtra(Intent.EXTRA_SUBJECT, "A & B")).getLaunchingUrl();
        assertTrue(url.toString().startsWith(SITE + "?action=create"));
        assertEquals(link, url.getQueryParameter("text"));
        assertEquals("A & B", url.getQueryParameter("title"));
    }

    @Test
    public void longTextIsSentAsAFormInstead() {
        String text = new String(new char[5000]).replace('\0', 'x');
        MainActivity activity = open(new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, text));
        assertEquals(SITE, activity.getLaunchingUrl().toString());
        assertEquals(text, SharingUtils.retrieveShareDataFromIntent(activity.getIntent()).text);
    }

    @Test
    public void picturesAreSentAsAForm() {
        Uri a = Uri.parse("content://photos/1"), b = Uri.parse("content://photos/2");
        MainActivity activity = open(new Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/*")
                .putParcelableArrayListExtra(Intent.EXTRA_STREAM, new ArrayList<>(Arrays.asList(a, b))));
        assertEquals(Arrays.asList(a, b), SharingUtils.retrieveShareDataFromIntent(activity.getIntent()).uris);
    }

    @Test
    public void shareTargetSettingIsReadable() throws Exception {
        androidx.browser.trusted.sharing.ShareTarget target =
                SharingUtils.parseShareTargetJson(context.getString(R.string.share_target));
        assertEquals(SITE + "share-target", target.action);
        assertEquals("images", target.params.files.get(0).name);
    }

    @Test
    public void otherAppsCannotOpenOtherSites() {
        Intent evil = new Intent(Intent.ACTION_VIEW, Uri.parse("https://evil.example/"));
        assertEquals(SITE, open(evil).getLaunchingUrl().toString());
    }
}
