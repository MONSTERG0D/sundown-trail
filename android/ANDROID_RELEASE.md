# Sundown Trail on Google Play: step by step

The `android` folder is a complete Android Studio project. It wraps the game in a full-screen app that plays offline (`com.theaamirsheikh.sundowntrail`, Android 8.0 and up, targeting Android 16 / API 36 as Google Play requires). Every build copies the current game from the folder above (`index.html`, `style.css`, `src/`, `assets/`, `vendor/`), so you never copy game files by hand.

Allow an afternoon for steps 1–4. Steps 5–9 run over about three weeks, mostly waiting: Google checks your identity, testers play for 14 days, then Google reviews the app.

---

## 1. Install Android Studio (once)
1. Download Android Studio from developer.android.com/studio and install it with the default options. It brings its own Java, so nothing else is needed.
2. On first start, pick **Standard** setup and let it download the Android SDK (a few GB).

## 2. Open the project
1. **File › Open…** and choose `E:\sundown-trail\android` (the `android` folder itself, not the game folder).
2. Click **Trust Project** if asked. Android Studio now *syncs*: it downloads Gradle 8.13, the Android Gradle Plugin 8.13.2 and Android 16 (API 36). The first time takes 5–15 minutes. Watch the bar at the bottom.
3. If it says an SDK platform or licence is missing, click the blue **Install** / **Accept** link in the message and let it finish.
4. If Android Studio offers an "upgrade assistant" for the Android Gradle Plugin, you can say **Not now**. The project is set up for 8.13.2 and works as it is.

## 3. Try it on your phone first
1. On the phone: **Settings › About phone** and tap **Build number** 7 times. Then **Settings › System › Developer options** and turn on **USB debugging**.
2. Plug the phone into the PC with a USB cable and accept the "Allow USB debugging" prompt on the phone.
3. In Android Studio, pick your phone in the device list at the top and press the green **Run ▶** button.
4. Check:
   - The game starts and the title screen shows the western font.
   - New game works, and the touch controls appear.
   - The back gesture opens the pause menu and the same gesture closes it.
   - Leave the app and come back: you land in the pause menu and **Continue** has your save.
   - Airplane mode: the game plays normally. Only the title-screen banner, the reward videos and gold packs need a connection.
   - The title screen shows a banner marked **Test Ad**, and **Trading Post › Gold › Watch** plays a test video and pays 15 gold (see section 10).

## 4. Make your signing key and build the release bundle (.aab)
Google Play only accepts a signed **Android App Bundle**.
1. **Build › Generate Signed App Bundle or APK…** › **Android App Bundle** › Next.
2. Under *Key store path* click **Create new…**
   - **Key store path:** somewhere *outside* the game folder, e.g. `E:\keys\sundown-trail-upload.jks`.
   - **Password:** a strong one. Write it down.
   - **Alias:** `upload`; **Password:** the same or another (write it down); **Validity:** 50 years.
   - **Certificate:** your name; you can leave the other fields empty.
3. Next › choose **release** › **Create**. When it finishes, click **locate**. The file is `android\app\release\app-release.aab`.
4. **Back up the `.jks` file and both passwords** (a password manager plus a copy on a USB stick or Drive). You sign every future update with this key. Never commit it to Git: the project's `.gitignore` already keeps `*.jks` out.

## 5. Create your Google Play developer account (once)
1. Go to **play.google.com/console/signup** and sign in with the Google account you want to own the game.
2. Choose a **personal** account (just you). Pay the one-time **US$25** fee.
3. Complete **identity verification**: a government ID, and your name and address exactly as on the ID. Verify your phone number and contact email.
4. The **developer name** is shown on the store, e.g. "THE AAMIR SHEIKH".
5. Verification can take from a few hours to a few days. You can do steps 6–7 while you wait.

## 6. Create the app in Play Console
1. **Create app**
   - **App name:** Sundown Trail
   - **Default language:** English (United States)
   - **App or game:** Game
   - **Free or paid:** Free
   - Tick both declarations.
2. Fill in everything under **Policy › App content** and **Grow › Store presence › Main store listing**. All the text, the answers and which graphic goes where are in **`store/listing.md`**. The graphics are in the `store` folder.
3. The **privacy policy URL** is `https://theaamirsheikh.com/sundown-trail/privacy.html`. That page must be live on the website before you submit.

## 7. Closed test: 12 testers for 14 days (required for new personal accounts)
Google won't let a new personal account publish until the app has been in a **closed test** with **at least 12 testers opted in for 14 days in a row**.
1. **Testing › Closed testing › Create track** (or use the ready-made "Closed testing – Alpha" track) › **Create new release**.
2. Upload `app-release.aab`. When asked, accept **Play App Signing**: Google keeps the final signing key and you keep the upload key from step 4. Release name: `1.0.0 (1)`. Save › **Review release** › **Start rollout to Closed testing**.
3. **Testers** tab › **Create email list** › add **at least 12 Google account emails**. Use 14–15 in case someone drops out: friends, family, classmates, your team. Pick **Countries / regions** (at least India).
4. Copy the **opt-in link** from the Testers tab and send it to everyone. Each tester must:
   - open the link and press **Become a tester**
   - install Sundown Trail from the Play Store link on that page
   - **stay opted in for 14 days in a row**. They don't have to play every day, but if someone opts out, they stop counting towards the 12.
5. Ask them to play a little and send feedback; you'll be asked about it in step 8. If you fix bugs, upload a new release to the same track with a higher `versionCode` (see "Updates" below).

## 8. Apply for production access
After 14 days with 12+ testers, the Play Console **Dashboard** shows **Apply for production**. Answer the questions about the test honestly: how many testers, what feedback you got, what you changed. Google usually replies within about 7 days.

## 9. Publish
1. **Production › Create new release** › add the bundle from the closed test (or a newer one) › release notes › **Review** › **Start rollout to Production**.
2. The first review usually takes a few days. You'll get an email when Sundown Trail is live.

## 10. Gold packs and ads (version 1.1, Part 25f)
The app sells gold through **Google Play Billing** and shows ads through **Google AdMob**: a banner on the title screen only, and reward videos the player chooses to watch for gold. Nothing interrupts play. Until you do the steps below, the app uses Google's **test** ad ids (they show "Test Ad" and earn nothing) and the gold packs show no price.

**Gold packs (Play Console)**
1. Play Console needs a **payments profile** before you can sell anything: **Settings › Payments profile** (or **Monetize › Monetization setup**), and set it up with your bank account for payouts. Google keeps a service fee from each sale (see Play Console's fee page for the current rate).
2. Upload a build that includes the billing library (version 1.1 or later) to a testing track first. Play Console asks for this before it lets you create products.
3. **Monetize › Products › One-time products › Create** four products with exactly these ids, each with one **Buy** purchase option:
   | Product id | Name | Suggested price (India) |
   | --- | --- | --- |
   | `gold_120` | A pouch of gold (120) | ₹89 |
   | `gold_650` | A saddlebag of gold (650) | ₹399 |
   | `gold_1400` | A strongbox of gold (1,400) | ₹799 |
   | `gold_3600` | A bank vault of gold (3,600) | ₹1,799 |
   Let Play convert the price for other countries. The ids, amounts and bonuses live in `src/data/monetization.js`; if you change one there, change it here too. Activate each product.
4. **Settings › License testing**: add your own and your testers' Google accounts. Their purchases use test cards and charge nothing. Buy each pack once with a test account: the gold arrives, and the game consumes the purchase so the pack can be bought again.

**Ads (AdMob)**
1. Sign in at **admob.google.com** with the same Google account and create the AdMob account (it links to an AdSense payments account; you're paid each month once earnings pass the payment threshold, about US$100 or the local equivalent).
2. **Apps › Add app** › Android › "Is the app listed on a supported app store?" **No** for now (link it to the Play listing once it's live). Copy the **App ID** (`ca-app-pub-…~…`).
3. **Ad units › Add ad unit**: one **Banner** ("Title banner") and one **Rewarded** ("Gold for a video", reward 15 gold). Copy both unit ids (`ca-app-pub-…/…`).
4. Paste the three ids into `android/app/src/main/res/values/monetization.xml`, replacing the test ids. **Never tap your own live ads**: AdMob closes accounts for it. To keep seeing test ads on your own phone, add it under **Settings › Test devices** in AdMob.
5. **Privacy & messaging › European regulations › Create message** and publish it. The app already shows Google's consent form where the law requires it (EEA, UK, Switzerland), and the Trading Post shows **Ad privacy choices** there.
6. Put an **app-ads.txt** file at `https://theaamirsheikh.com/app-ads.txt` with the line AdMob shows you (**Apps › View all apps › app-ads.txt**), and set the website on the Play listing. Without it, many advertisers won't bid.
7. In Play Console, update **App content › Ads** to *Yes* and the **Data safety** form, both as written in `store/listing.md`, and raise `versionCode` before uploading.

**Which ads earn most:** reward videos earn far more per view than banners (roughly ₹80–400 per 1,000 views in India against ₹25–80 for banners, and several times that in the US), and players choose them, so they don't hurt reviews. Start with AdMob alone. Once there are a few thousand players a day, add **mediation** (AdMob mediation with networks such as InMobi or AppLovin, or AppLovin MAX) so several networks bid for each ad; the networks claim 30–100% more, so test it on your own numbers.

**The website version:** ads there come from **AdSense** (H5 Games Ads, the Ad Placement API, for the reward video; a normal display unit for the title banner). Apply at adsense.google.com with theaamirsheikh.com, then request H5 Games Ads access. When approved, put your `ca-pub-…` id and the banner slot in `src/data/monetization.js` (`web.adsenseClient`, `web.bannerSlot`) and set `web.test` to `false`. Gold packs aren't sold on the website; it says they're in the Android app.

---

## Updates
1. Change the game as usual.
2. In `android/app/build.gradle`, raise **`versionCode`** by 1 (2, 3, …) and set **`versionName`** (e.g. `1.0.1`).
3. **Build › Generate Signed App Bundle** with the same key › upload to a new release in Play Console.

## If something goes wrong
- **Sync fails with "Could not resolve…":** check the internet connection, then **File › Sync Project with Gradle Files**.
- **"Your app must target API level 36":** check `targetSdk 36` in `app/build.gradle`. Google raises this every year around August.
- **Black screen in the app:**
  1. Update **Android System WebView** and **Chrome** on the phone from the Play Store (the game runs in the phone's WebView, which needs WebGL 2).
  2. Then in Android Studio: **View › Tool Windows › Logcat** and filter on `chromium` to see the error.
- **No ads in the app:** it's normal for the first minutes after install, with no connection, or if the player declined the consent form in the EEA/UK. With real ids, new ad units can take an hour or so to start filling. Logcat filtered on `Ads` shows the reason.
- **Gold packs show no price:** the products aren't created or active in Play Console yet, the app wasn't installed from Play (test with a build from a testing track), or the account isn't a licence tester.
- **Debugging the game inside the app:** with the phone plugged in, open `chrome://inspect` in Chrome on the PC to inspect the app's WebView. It's on in debug builds.
