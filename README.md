# PASS FIRE v1.03

BR, CS (फैक्ट्री) और 1v1 वाला Android शूटर। अकेले बॉट के साथ, या रूम कोड से 4 दोस्तों तक।

## APK
हर push पर GitHub Actions APK बनाता है। डाउनलोड: **Releases → v1.03 → PASS-FIRE-v1.03.apk**

## फ़ाइलें
| पाथ | काम |
|---|---|
| `app/src/main/assets/www/index.html`, `style.css` | स्क्रीन और HUD |
| `.../js/ui.js` | लॉगिन → नाम → लॉबी, पैनल, कंट्रोल |
| `.../js/game.js` | गेमप्ले, बॉट, गाड़ियाँ |
| `.../js/world.js`, `gl.js` | नक्शे और 3D रेंडरर |
| `.../js/store.js` | Prime, Luck Royale, बैन/टोकन |
| `.../js/audio.js` | साउंड, माइक, वॉइस चैट |
| `.../js/net.js` | ऑनलाइन रूम और निमंत्रण |
| `.../js/glb.js`, `shop.js` | 3D मॉडल, शॉप और डाउनलोड |
| `.../js/ads.js`, `ad.html` | 30 सेकंड वाले ऐड |
| `config/admin.json` | कंट्रोलर से आने वाले बैन/टोकन |
| `app/src/main/java/.../MainActivity.java` | Android ऐप |

जाँच: `node --test tests/store.test.js`

## अभी की सीमाएँ
- ऑनलाइन खेल एक सार्वजनिक टेस्ट सर्वर (`broker.emqx.io`) से चलता है: यह निजी नहीं है, धीमा या बंद हो सकता है, और धोखाधड़ी रोकी नहीं जा सकती।
- वॉइस चैट सीधे फ़ोन-से-फ़ोन (WebRTC) जुड़ती है; कुछ मोबाइल नेटवर्क पर नहीं जुड़ती।
- लीडरबोर्ड और दोस्तों के आँकड़े बॉट/डेमो हैं।
- BR में ज़मीन पर पड़ा सामान हर फ़ोन पर अलग-अलग उठता है।
- डेटा फ़ोन में रहता है। ऐप का डेटा मिटाने पर नया UID बनता है, और जानकार खिलाड़ी बैन/टोकन से बच सकता है।
- यह रिपो पब्लिक है, इसलिए `admin.json` के UID और बैन के कारण सब देख सकते हैं।
- APK debug-signed है: नया बिल्ड डालने से पहले पुराना ऐप हटाना पड़ सकता है (डेटा मिट जाएगा)।

## श्रेय
`model/sigmax.glb`: "Sigmax character" — mmypro706, Sketchfab (https://sketchfab.com/3d-models/sigmax-character-56fa373c14b1401ea4efbd3b30ab831e), CC BY 4.0.

`model/clock.glb`: "New clock tower map free fire max" — 3D KING FF, Sketchfab (https://sketchfab.com/3d-models/new-clock-tower-map-free-fire-max-89d64661f3844e538a3dbb8c6fb05585), CC BY 4.0 (textures resized).
