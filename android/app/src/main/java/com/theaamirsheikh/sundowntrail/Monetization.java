package com.theaamirsheikh.sundowntrail;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Sundown Trail (Part 25f): gold packs through Google Play Billing, and ads through AdMob (a banner on the title
 * screen only, and rewarded ads the player chooses to watch for gold), behind Google's consent form (UMP).
 *
 * The game talks to this class through {@link Bridge}, added to the WebView as {@code window.SundownNative}; replies
 * go back as {@code window.sundownNative(kind, json)} (see src/store/Native.js). The game credits gold for a purchase
 * once per purchase token and then asks for it to be consumed, so a pack paid for while the app was closed is
 * delivered the next time it starts (restorePurchases).
 *
 * Ad unit ids and the AdMob app id are in res/values/monetization.xml: Google's TEST ids until you replace them.
 */
final class Monetization implements PurchasesUpdatedListener {
    private final Activity activity;
    private final WebView web;
    private final FrameLayout bannerBox;
    private final Handler main = new Handler(Looper.getMainLooper());
    final Bridge bridge = new Bridge();

    private BillingClient billing;
    private volatile boolean billingReady;
    private final Map<String, ProductDetails> products = new ConcurrentHashMap<>();

    private ConsentInformation consent;
    private final AtomicBoolean adsStarted = new AtomicBoolean(false);
    private AdView banner;
    private volatile RewardedAd rewarded;
    private boolean rewardedLoading;
    private boolean bannerWanted;

    Monetization(Activity activity, WebView web, FrameLayout bannerBox) {
        this.activity = activity;
        this.web = web;
        this.bannerBox = bannerBox;
    }

    void start() {
        startBilling();
        startConsent();
    }

    void onPause() { if (banner != null) banner.pause(); }

    void onResume() { if (banner != null && bannerWanted) banner.resume(); }

    void onDestroy() {
        if (banner != null) { banner.destroy(); banner = null; }
        if (billing != null) { billing.endConnection(); billing = null; }
    }

    // ------------------------------------------------------------------ the game's side
    public final class Bridge {
        @JavascriptInterface public boolean billingReady() { return billingReady; }

        @JavascriptInterface public void queryProducts(String json) {
            final List<String> ids = new ArrayList<>();
            try { JSONArray a = new JSONArray(json); for (int i = 0; i < a.length(); i++) ids.add(a.getString(i)); } catch (Exception ignored) { }
            main.post(() -> query(ids));
        }

        @JavascriptInterface public void buy(String id) { main.post(() -> launch(id)); }

        @JavascriptInterface public void consume(String token) { main.post(() -> consumeToken(token)); }

        @JavascriptInterface public void restorePurchases() { main.post(Monetization.this::restore); }

        @JavascriptInterface public void showBanner(boolean show) { main.post(() -> setBanner(show)); }

        @JavascriptInterface public boolean rewardedReady() { return rewarded != null; }

        @JavascriptInterface public void showRewarded(String req) { main.post(() -> showRewardedAd(req)); }

        @JavascriptInterface public boolean privacyOptionsRequired() {
            return consent != null && consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        }

        @JavascriptInterface public void showPrivacyOptions() {
            main.post(() -> UserMessagingPlatform.showPrivacyOptionsForm(activity, formError -> { }));
        }
    }

    private void send(String kind, JSONObject o) {
        final String js = "window.sundownNative && window.sundownNative('" + kind + "'," + JSONObject.quote(o.toString()) + ")";
        main.post(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    private static JSONObject obj(Object... kv) {
        JSONObject o = new JSONObject();
        try { for (int i = 0; i + 1 < kv.length; i += 2) o.put(String.valueOf(kv[i]), kv[i + 1]); } catch (Exception ignored) { }
        return o;
    }

    // ------------------------------------------------------------------ Google Play Billing (gold packs)
    private void startBilling() {
        billing = BillingClient.newBuilder(activity)
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        billing.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                billingReady = result.getResponseCode() == BillingClient.BillingResponseCode.OK;
                send("billing", obj("type", "ready", "ok", billingReady));
                if (billingReady) restore();
            }

            @Override
            public void onBillingServiceDisconnected() {
                billingReady = false; // the library reconnects on the next call (enableAutoServiceReconnection)
            }
        });
    }

    private void query(List<String> ids) {
        if (billing == null || ids.isEmpty()) return;
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        for (String id : ids) {
            list.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        }
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (result, details) -> {
            JSONArray items = new JSONArray();
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && details != null) {
                for (ProductDetails d : details.getProductDetailsList()) {
                    products.put(d.getProductId(), d);
                    ProductDetails.OneTimePurchaseOfferDetails offer = offerOf(d);
                    items.put(obj("id", d.getProductId(), "price", offer != null ? offer.getFormattedPrice() : "", "title", d.getName()));
                }
            }
            send("billing", obj("type", "products", "items", items, "code", result.getResponseCode()));
        });
    }

    private static ProductDetails.OneTimePurchaseOfferDetails offerOf(ProductDetails d) {
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = d.getOneTimePurchaseOfferDetailsList();
        return offers != null && !offers.isEmpty() ? offers.get(0) : null;
    }

    private void launch(String id) {
        ProductDetails d = products.get(id);
        if (billing == null || d == null) {
            send("billing", obj("type", "error", "id", id, "message", "That pack isn't available yet."));
            query(Collections.singletonList(id));
            return;
        }
        BillingFlowParams.ProductDetailsParams.Builder pb = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d);
        ProductDetails.OneTimePurchaseOfferDetails offer = offerOf(d);
        if (offer != null && offer.getOfferToken() != null) pb.setOfferToken(offer.getOfferToken());
        BillingFlowParams params = BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(pb.build())).build();
        BillingResult r = billing.launchBillingFlow(activity, params);
        if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
            send("billing", obj("type", "error", "id", id, "code", r.getResponseCode(), "message", r.getDebugMessage()));
        }
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) deliver(p);
        } else if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            send("billing", obj("type", "cancelled"));
        } else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            restore(); // a pack paid for but not yet consumed: deliver it now
        } else {
            send("billing", obj("type", "error", "code", code, "message", result.getDebugMessage()));
        }
    }

    private void deliver(Purchase p) {
        int st = p.getPurchaseState();
        String state = st == Purchase.PurchaseState.PURCHASED ? "purchased" : st == Purchase.PurchaseState.PENDING ? "pending" : "unknown";
        for (String id : p.getProducts()) {
            send("billing", obj("type", "purchase", "id", id, "token", p.getPurchaseToken(), "orderId", p.getOrderId(),
                    "quantity", p.getQuantity(), "state", state));
        }
    }

    private void restore() {
        if (billing == null) return;
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (result, list) -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && list != null) for (Purchase p : list) deliver(p);
        });
    }

    private void consumeToken(String token) {
        if (billing == null || token == null || token.isEmpty()) return;
        billing.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(),
                (result, t) -> send("billing", obj("type", "consumed", "token", t, "ok", result.getResponseCode() == BillingClient.BillingResponseCode.OK)));
    }

    // ------------------------------------------------------------------ consent and AdMob
    private void startConsent() {
        consent = UserMessagingPlatform.getConsentInformation(activity);
        ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
        consent.requestConsentInfoUpdate(activity, params,
                () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, formError -> { if (consent.canRequestAds()) startAds(); }),
                requestError -> { if (consent.canRequestAds()) startAds(); });
        if (consent.canRequestAds()) startAds();
    }

    private void startAds() {
        if (!adsStarted.compareAndSet(false, true)) return;
        new Thread(() -> MobileAds.initialize(activity, status -> main.post(() -> {
            loadRewarded();
            if (bannerWanted) setBanner(true);
        }))).start();
    }

    private void setBanner(boolean show) {
        bannerWanted = show;
        if (!show) {
            bannerBox.setVisibility(View.GONE);
            if (banner != null) banner.pause();
            return;
        }
        if (!adsStarted.get()) return; // shown once the SDK is ready (startAds)
        if (banner == null) {
            banner = new AdView(activity);
            banner.setAdUnitId(activity.getString(R.string.admob_banner_id));
            DisplayMetrics m = activity.getResources().getDisplayMetrics();
            int widthDp = Math.min(468, (int) (m.widthPixels / m.density));
            banner.setAdSize(AdSize.getLargeAnchoredAdaptiveBannerAdSize(activity, widthDp));
            bannerBox.addView(banner);
            banner.loadAd(new AdRequest.Builder().build());
        } else {
            banner.resume();
        }
        bannerBox.setVisibility(View.VISIBLE);
    }

    private void loadRewarded() {
        if (rewarded != null || rewardedLoading || !adsStarted.get()) return;
        rewardedLoading = true;
        RewardedAd.load(activity, activity.getString(R.string.admob_rewarded_id), new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(RewardedAd ad) { rewarded = ad; rewardedLoading = false; }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                rewarded = null; rewardedLoading = false;
                main.postDelayed(Monetization.this::loadRewarded, 60_000); // try again in a minute
            }
        });
    }

    private void showRewardedAd(String req) {
        RewardedAd ad = rewarded;
        if (ad == null) {
            send("ads", obj("type", "rewarded", "req", req, "earned", false));
            loadRewarded();
            return;
        }
        rewarded = null;
        final boolean[] earned = {false};
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdShowedFullScreenContent() { send("ads", obj("type", "open")); }

            @Override
            public void onAdDismissedFullScreenContent() {
                send("ads", obj("type", "closed"));
                send("ads", obj("type", "rewarded", "req", req, "earned", earned[0]));
                loadRewarded();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError error) {
                send("ads", obj("type", "rewarded", "req", req, "earned", false));
                loadRewarded();
            }
        });
        ad.show(activity, reward -> earned[0] = true);
    }
}
