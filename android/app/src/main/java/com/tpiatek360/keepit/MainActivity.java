package com.tpiatek360.keepit;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import androidx.browser.customtabs.CustomTabsCallback;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Opens the KeepIt site full screen in Chrome's engine and hands it whatever was shared. */
public class MainActivity extends LauncherActivity {
    // Longer text goes to the site as a form, like pictures do: web servers refuse long addresses
    private static final int MAX_ADDRESS_LENGTH = 4000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        Uri noteAddress = addressForSharedText(getIntent());
        if (noteAddress != null) {
            // Put into the address, shared text arrives even where Chrome won't deliver a form
            Intent open = new Intent(Intent.ACTION_VIEW, noteAddress, this, MainActivity.class);
            open.setFlags(getIntent().getFlags());
            setIntent(open);
        }
        super.onCreate(savedInstanceState);
    }

    /** Other apps can start this activity too, so never open anything but the KeepIt site. */
    @Override
    protected Uri getLaunchingUrl() {
        Uri site = Uri.parse(getString(R.string.site_url));
        Uri asked = getIntent().getData();
        boolean isOwnSite = asked != null && "https".equals(asked.getScheme())
                && site.getAuthority().equals(asked.getAuthority());
        return isOwnSite ? asked : site;
    }

    /**
     * The library's own callback closes the app on purpose when Chrome reports a problem, such as
     * not yet having confirmed that the app belongs to the site. This one ignores such reports, so
     * the worst case is an address bar or Chrome's own error page.
     */
    @Override
    protected CustomTabsCallback getCustomTabsCallback() {
        return new CustomTabsCallback();
    }

    private Uri addressForSharedText(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || intent.hasExtra(Intent.EXTRA_STREAM)) {
            return null;
        }
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null) return null;
        Uri.Builder address = Uri.parse(getString(R.string.site_url)).buildUpon()
                .appendQueryParameter("action", "create")
                .appendQueryParameter("text", text.toString());
        CharSequence title = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
        if (title != null) address.appendQueryParameter("title", title.toString());
        Uri result = address.build();
        return result.toString().length() <= MAX_ADDRESS_LENGTH ? result : null;
    }
}
