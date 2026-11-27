# Sundown Trail on Google Play: step by step

The `android` folder is a complete Android Studio project. It wraps the game in a full-screen, fully offline app (`com.theaamirsheikh.sundowntrail`, Android 8.0 and up, targeting Android 16 / API 36 as Google Play requires). Every build copies the current game from the folder above (`index.html`, `style.css`, `src/`, `assets/`, `vendor/`), so you never copy game files by hand.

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
   - Airplane mode changes nothing: the game needs no internet.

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
- **Debugging the game inside the app:** with the phone plugged in, open `chrome://inspect` in Chrome on the PC to inspect the app's WebView. It's on in debug builds.
