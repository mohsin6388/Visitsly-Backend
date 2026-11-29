/**
 * Every message the BACKEND writes to a customer (not the AI chat itself),
 * in all 14 supported languages. Picked by the conversation's saved language
 * (see localize.js → t()).
 *
 * Placeholders
 *   {name}          " Ravi" (with a leading space) or ""
 *   {projectParen}  " (Omega Heights)" or ""
 *   {projectLine}   "\n🏠 Omega Heights, Sector 150\n📍 map link" or ""
 *   {project} {other} {person} {phone} {agent} {company}
 *   {day}           "tomorrow (Fri, 27 Nov)" / "Fri, 27 Nov" in that language
 *   {time}          "11:00 AM"
 *   {date}          "27 Nov"
 *   {when}          one of the call.when* lines
 *
 * WhatsApp button titles (visit.btnYes / visit.btnNo) must stay ≤ 20 characters.
 * Hindi = Devanagari, Hinglish = Roman Hindi; they are separate on purpose.
 */

/** E0: asked once, in English, when the customer's first message is English. */
const LANGUAGE_QUESTION = "Which language would you prefer to chat in?";

const MESSAGES = {
  English: {
    "visit.intro": "Hello{name}! ",
    "visit.introMissedCall":
      "Hello{name}! We called you to confirm your site visit but couldn't reach you 🙏\n\n",
    "visit.askDay":
      "Which day and time would suit you for the site visit{projectParen}? Just reply here.",
    "visit.scheduled":
      "Your site visit{projectParen} is scheduled for {day} at {time}.\n\nWill you be coming? Please confirm with *YES*, or reply *NO* to change the date.",
    "visit.btnYes": "Yes, I'll come ✅",
    "visit.btnNo": "No, change date",
    "visit.ackYes":
      "Thank you! Your visit is confirmed for {day} at {time}. See you there 🙏",
    "visit.ackNo":
      "No problem 🙏 Which other day and time would suit you for the visit? If you're not sure yet, just tell me when we should get back to you.",
    "visit.callMoved":
      "📅 As discussed on the call, your site visit is moved to {day} at {time}.{projectLine}\nPlease reply *YES* to confirm, or *NO* to change it.",
    "visit.callConfirmed":
      "✅ Your site visit is confirmed for {day} at {time}.{projectLine}\nSee you there! 🙏",
    "visit.callFollowUp":
      "Sure 🙏 We'll get in touch with you around {date}. Message us here anytime if you'd like to visit earlier.",
    "visit.callDeclined":
      "Thanks for your time on the call 🙏 Which other day and time would suit you for the visit? Or tell me when we should get back to you.",
    "call.callback":
      "Sure 🙏 We'll call you {when}. If another time suits you better, just reply here.",
    "call.whenToday": "today around {time}",
    "call.whenTomorrow": "tomorrow around {time}",
    "call.whenDate": "on {date} around {time}",
    "call.dropped":
      "Hi{name}! Our call got cut 🙏 Shall we continue here? Which day would suit you for a site visit?",
    "call.interested":
      "Hi{name}! Thanks for talking to us on the call 🙏 Which day and time would suit you for a site visit?",
    "call.notReached":
      "Hi{name}! We tried calling you about your property search 🙏 What kind of property are you looking for? You can reply here anytime.",
    "ai.hold": "Got your message 🙏 I'll reply with the details in a minute.",
    "media.photosCaption": "Photos of {project} 🏠",
    "media.brochureCaption": "{project} brochure 📄",
    "media.altBrochure":
      "I don't have the brochure for {project} right now, but I do have the brochure for {other}. Shall I send that?",
    "media.offerBoth": "Shall I send photos or the brochure?",
    "media.offerImages": "Shall I send the photos?",
    "media.offerBrochure": "Shall I send the brochure?",
    "referral.number":
      "{person}'s number: {phone}\nYou can WhatsApp or call directly 🙂",
    "optout.ack":
      'Okay, we won\'t message you again. Send "Hi" here anytime you need us 🙏',
    "followup.1":
      "Hi{name}! Following up on your property requirement. Are you still looking? Happy to help.",
    "followup.2":
      "Hi{name}, we have some good options ready for you. Would you like to book a site visit?",
    "followup.3":
      "Hi{name}, checking one last time. No worries if now isn't the time — message us here whenever you need.",
    "followup.4":
      "Hi{name}, let us know if you're still looking for a property — we're here to help.",
    "reengage.1":
      "Hi{name}! Last time you said it wasn't the right time — no problem 🙂 We have some new options and offers. Reply \"Yes\" if you'd like to see them.",
    "reengage.2":
      "Hi{name}, just checking in — are you looking for a property now? Message us here anytime. (Reply STOP to opt out.)",
    "followup.analyzer":
      "Hi{name}, shall we continue with your property requirement?",
    "followup.afterCallDate":
      "Hi{name}! You asked us to get back to you around now — shall we plan your site visit? Which day works for you?",
    "followup.afterCall":
      "Hi{name}! Following up on our call — would you like to plan a site visit? Which day suits you?",
    "quote.caption":
      "{project} — cost sheet {number}. All-inclusive Rs. {total}",
    "voice.hello": "Hello{name}, this is {agent} from {company}.",
    "voice.confirm":
      "You booked a site visit{projectParen} for {day} at {time}. I'm calling to confirm — will you be able to come? Please say yes or no.",
    "voice.confirmTentative":
      "You showed interest in a site visit{projectParen}. Which day and time would suit you?",
    "voice.reminder":
      "Just a reminder: your site visit{projectParen} is today at {time}, and it is confirmed. Will you be coming?",
    "voice.enquiry":
      "You had enquired about {project} — is this a good time to talk for a minute?",
    "voice.enquiryCold":
      "I'm calling to tell you about some properties we have — is this a good time to talk for a minute?",
  },

  Hinglish: {
    "visit.intro": "Namaste{name}! ",
    "visit.introMissedCall":
      "Namaste{name}! Humne aapki site visit confirm karne ke liye call kiya tha, lekin baat nahi ho paayi 🙏\n\n",
    "visit.askDay":
      "Aap site visit{projectParen} ke liye kis din aur kitne baje aana chahenge? Yahin reply kar dijiye.",
    "visit.scheduled":
      "Aapki site visit{projectParen} {day}, {time} par scheduled hai.\n\nKya aap aa rahe hain? Confirm karne ke liye *YES* reply karein. Time badalna ho to *NO* likhein.",
    "visit.btnYes": "Haan, confirm ✅",
    "visit.btnNo": "Nahi / date badlo",
    "visit.ackYes":
      "Dhanyavaad! Aapki visit {day}, {time} ke liye confirm ho gayi hai. Hum aapka intezaar karenge 🙏",
    "visit.ackNo":
      "Koi baat nahi 🙏 Aap kis din aur kitne baje aa sakte hain? Agar abhi pakka nahi hai to bata dijiye — hum aapse kab dobara baat karein?",
    "visit.callMoved":
      "📅 Call par baat ke hisaab se aapki site visit ab {day}, {time} par hai.{projectLine}\nConfirm karne ke liye *YES* likhiye, ya date badalne ke liye *NO*.",
    "visit.callConfirmed":
      "✅ Aapki site visit {day}, {time} ke liye confirm hai.{projectLine}\nMilte hain! 🙏",
    "visit.callFollowUp":
      "Theek hai 🙏 Hum aapse {date} ke aas-paas sampark karenge. Pehle visit karna ho to yahin message kar dijiye.",
    "visit.callDeclined":
      "Call par baat karne ke liye dhanyavaad 🙏 Aap kis din aur kitne baje visit ke liye aa sakte hain? Ya bata dijiye hum aapse kab dobara baat karein.",
    "call.callback":
      "Theek hai 🙏 Hum aapko {when} call karenge. Koi aur time theek ho to yahin bata dijiye.",
    "call.whenToday": "aaj {time} ke aas-paas",
    "call.whenTomorrow": "kal {time} ke aas-paas",
    "call.whenDate": "{date} ko {time} ke aas-paas",
    "call.dropped":
      "Hi{name}! Hamari call beech mein kat gayi 🙏 Yahin baat aage badhayein? Site visit ke liye kaunsa din theek rahega?",
    "call.interested":
      "Hi{name}! Call par baat karne ke liye dhanyavaad 🙏 Site visit ke liye kaunsa din aur time theek rahega?",
    "call.notReached":
      "Hi{name}! Humne aapko property ke baare mein call kiya tha 🙏 Aap kis tarah ki property dekh rahe hain? Yahin reply kar dijiye.",
    "ai.hold":
      "Aapka message mil gaya hai 🙏 Ek minute me aapko details ke saath reply karte hain.",
    "media.photosCaption": "{project} ki photos 🏠",
    "media.brochureCaption": "{project} ka brochure 📄",
    "media.altBrochure":
      "Mere paas abhi {project} ka brochure available nahi hai. Mere paas {other} ka brochure available hai. Kya main woh bhej doon?",
    "media.offerBoth": "Photos ya brochure bhejun?",
    "media.offerImages": "Photos bhejun?",
    "media.offerBrochure": "Brochure bhejun?",
    "referral.number":
      "{person} ka number: {phone}\nAap directly WhatsApp/call kar sakte hain 🙂",
    "optout.ack":
      'Theek hai, ab hum aapko message nahi karenge. Kabhi bhi zarurat ho to yahin "Hi" bhej dijiye 🙏',
    "followup.1":
      "Hi{name}! Aapki property requirement ke baare mein follow-up kar rahe hain. Kya aap abhi bhi dekh rahe hain? Hum madad ke liye ready hain.",
    "followup.2":
      "Hi{name}, aapke liye kuch acche options ready hain. Kya aap site visit book karna chahenge?",
    "followup.3":
      "Hi{name}, aakhri baar pooch rahe hain. Abhi sahi time nahi hai to koi baat nahi — jab bhi zarurat ho yahin message kar dijiye.",
    "followup.4":
      "Hi{name}, agar aap abhi bhi property dekh rahe hain to batayein — hum madad ke liye yahin hain.",
    "reengage.1":
      'Hi{name}! Pichhli baar aapne kaha tha ki abhi sahi time nahi hai — koi baat nahi 🙂 Hamare paas kuch naye options aur offers hain. Dekhna ho to "Haan" reply karein.',
    "reengage.2":
      "Hi{name}, bas haal-chaal poochne ke liye — kya aap abhi property dekh rahe hain? Kabhi bhi yahin message karein. (Message band karne ke liye STOP likhein.)",
    "followup.analyzer":
      "Namaste{name}, aapki property requirement par aage baat karein?",
    "followup.afterCallDate":
      "Hi{name}! Aapne kaha tha ki hum is time ke aas-paas sampark karein — site visit plan karein? Aapke liye kaunsa din theek rahega?",
    "followup.afterCall":
      "Hi{name}! Hamari call ke baad follow-up kar rahe hain — kya aap site visit plan karna chahenge? Kaunsa din theek rahega?",
    "quote.caption":
      "{project} ki cost sheet {number}. Sab milakar total Rs. {total}",
    "voice.hello": "Namaste{name}, main {company} se {agent} hoon.",
    "voice.confirm":
      "Aapki site visit{projectParen} {day}, {time} ke liye book hai. Confirm karne ke liye call kiya hai — kya aap aa payenge? Haan ya na mein bata dijiye.",
    "voice.confirmTentative":
      "Aapne site visit{projectParen} ke liye haan kaha tha. Aap kis din aur kitne baje aana chahenge?",
    "voice.reminder":
      "Bas yaad dilane ke liye call kiya hai — aapki site visit{projectParen} aaj {time} par confirm hai. Kya aap aa rahe hain?",
    "voice.enquiry":
      "Aapne {project} ke baare mein enquiry ki thi — kya abhi ek minute baat kar sakte hain?",
    "voice.enquiryCold":
      "Aapko hamari properties ke baare mein batane ke liye call kiya hai — kya abhi ek minute baat kar sakte hain?",
  },

  Hindi: {
    "visit.intro": "नमस्ते{name}! ",
    "visit.introMissedCall":
      "नमस्ते{name}! हमने आपकी site visit confirm करने के लिए call किया था, लेकिन बात नहीं हो पाई 🙏\n\n",
    "visit.askDay":
      "आप site visit{projectParen} के लिए किस दिन और कितने बजे आना चाहेंगे? यहीं reply कर दीजिए।",
    "visit.scheduled":
      "आपकी site visit{projectParen} {day}, {time} पर तय है।\n\nक्या आप आ रहे हैं? Confirm करने के लिए *हाँ* लिखें, समय बदलना हो तो *नहीं* लिखें।",
    "visit.btnYes": "हाँ, confirm ✅",
    "visit.btnNo": "नहीं, तारीख बदलें",
    "visit.ackYes":
      "धन्यवाद! आपकी visit {day}, {time} के लिए confirm हो गई है। हम आपका इंतज़ार करेंगे 🙏",
    "visit.ackNo":
      "कोई बात नहीं 🙏 आप किस दिन और कितने बजे आ सकते हैं? अगर अभी पक्का नहीं है तो बता दीजिए — हम आपसे दोबारा कब बात करें?",
    "visit.callMoved":
      "📅 Call पर हुई बात के अनुसार आपकी site visit अब {day}, {time} पर है।{projectLine}\nConfirm करने के लिए *हाँ* लिखें, या तारीख बदलने के लिए *नहीं*।",
    "visit.callConfirmed":
      "✅ आपकी site visit {day}, {time} के लिए confirm है।{projectLine}\nमिलते हैं! 🙏",
    "visit.callFollowUp":
      "ठीक है 🙏 हम आपसे {date} के आसपास संपर्क करेंगे। पहले visit करनी हो तो यहीं message कर दीजिए।",
    "visit.callDeclined":
      "Call पर बात करने के लिए धन्यवाद 🙏 आप किस दिन और कितने बजे visit के लिए आ सकते हैं? या बता दीजिए हम आपसे दोबारा कब बात करें।",
    "call.callback":
      "ठीक है 🙏 हम आपको {when} call करेंगे। कोई और समय ठीक हो तो यहीं बता दीजिए।",
    "call.whenToday": "आज {time} के आसपास",
    "call.whenTomorrow": "कल {time} के आसपास",
    "call.whenDate": "{date} को {time} के आसपास",
    "call.dropped":
      "नमस्ते{name}! हमारी call बीच में कट गई 🙏 क्या यहीं बात आगे बढ़ाएँ? Site visit के लिए कौन-सा दिन ठीक रहेगा?",
    "call.interested":
      "नमस्ते{name}! Call पर बात करने के लिए धन्यवाद 🙏 Site visit के लिए कौन-सा दिन और समय ठीक रहेगा?",
    "call.notReached":
      "नमस्ते{name}! हमने आपको property के बारे में call किया था 🙏 आप किस तरह की property देख रहे हैं? यहीं reply कर दीजिए।",
    "ai.hold":
      "आपका message मिल गया है 🙏 एक मिनट में details के साथ जवाब देते हैं।",
    "media.photosCaption": "{project} की photos 🏠",
    "media.brochureCaption": "{project} का brochure 📄",
    "media.altBrochure":
      "अभी मेरे पास {project} का brochure नहीं है, लेकिन {other} का brochure है। क्या वह भेज दूँ?",
    "media.offerBoth": "Photos या brochure भेजूँ?",
    "media.offerImages": "Photos भेजूँ?",
    "media.offerBrochure": "Brochure भेजूँ?",
    "referral.number":
      "{person} का नंबर: {phone}\nआप सीधे WhatsApp या call कर सकते हैं 🙂",
    "optout.ack":
      'ठीक है, अब हम आपको message नहीं करेंगे। कभी भी ज़रूरत हो तो यहीं "Hi" भेज दीजिए 🙏',
    "followup.1":
      "नमस्ते{name}! आपकी property requirement के बारे में follow-up कर रहे हैं। क्या आप अभी भी देख रहे हैं? हम मदद के लिए तैयार हैं।",
    "followup.2":
      "नमस्ते{name}, आपके लिए कुछ अच्छे options तैयार हैं। क्या आप site visit book करना चाहेंगे?",
    "followup.3":
      "नमस्ते{name}, आख़िरी बार पूछ रहे हैं। अभी सही समय नहीं है तो कोई बात नहीं — जब भी ज़रूरत हो, यहीं message कर दीजिए।",
    "followup.4":
      "नमस्ते{name}, अगर आप अभी भी property देख रहे हैं तो बताइए — हम मदद के लिए यहीं हैं।",
    "reengage.1":
      'नमस्ते{name}! पिछली बार आपने कहा था कि अभी सही समय नहीं है — कोई बात नहीं 🙂 हमारे पास कुछ नए options और offers हैं। देखना हो तो "हाँ" लिखें।',
    "reengage.2":
      "नमस्ते{name}, बस हाल-चाल पूछने के लिए — क्या आप अभी property देख रहे हैं? कभी भी यहीं message करें। (Message बंद करने के लिए STOP लिखें।)",
    "followup.analyzer":
      "नमस्ते{name}, आपकी property requirement पर आगे बात करें?",
    "followup.afterCallDate":
      "नमस्ते{name}! आपने कहा था कि हम इस समय के आस-पास संपर्क करें — क्या site visit plan करें? आपके लिए कौन-सा दिन ठीक रहेगा?",
    "followup.afterCall":
      "नमस्ते{name}! हमारी call के बाद follow-up कर रहे हैं — क्या आप site visit plan करना चाहेंगे? कौन-सा दिन ठीक रहेगा?",
    "quote.caption":
      "{project} की cost sheet {number}। सब मिलाकर कुल Rs. {total}",
    "voice.hello": "नमस्ते{name}, मैं {company} से {agent} हूँ।",
    "voice.confirm":
      "आपकी site visit{projectParen} {day}, {time} के लिए book है। Confirm करने के लिए call किया है — क्या आप आ पाएँगे? हाँ या ना में बता दीजिए।",
    "voice.confirmTentative":
      "आपने site visit{projectParen} के लिए हाँ कहा था। आप किस दिन और कितने बजे आना चाहेंगे?",
    "voice.reminder":
      "बस याद दिलाने के लिए call किया है — आपकी site visit{projectParen} आज {time} पर confirm है। क्या आप आ रहे हैं?",
    "voice.enquiry":
      "आपने {project} के बारे में enquiry की थी — क्या अभी एक मिनट बात कर सकते हैं?",
    "voice.enquiryCold":
      "आपको हमारी properties के बारे में बताने के लिए call किया है — क्या अभी एक मिनट बात कर सकते हैं?",
  },

  Urdu: {
    "visit.intro": "السلام علیکم{name}! ",
    "visit.introMissedCall":
      "السلام علیکم{name}! ہم نے آپ کی سائٹ وزٹ کی تصدیق کے لیے کال کی تھی، لیکن بات نہیں ہو سکی 🙏\n\n",
    "visit.askDay":
      "آپ سائٹ وزٹ{projectParen} کے لیے کس دن اور کتنے بجے آنا چاہیں گے؟ یہیں جواب دے دیں۔",
    "visit.scheduled":
      "آپ کی سائٹ وزٹ{projectParen} {day}، {time} پر طے ہے۔\n\nکیا آپ آ رہے ہیں؟ تصدیق کے لیے *ہاں* لکھیں، وقت بدلنا ہو تو *نہیں* لکھیں۔",
    "visit.btnYes": "ہاں، تصدیق ✅",
    "visit.btnNo": "نہیں، تاریخ بدلیں",
    "visit.ackYes":
      "شکریہ! آپ کی وزٹ {day}، {time} کے لیے کنفرم ہو گئی ہے۔ ہم آپ کا انتظار کریں گے 🙏",
    "visit.ackNo":
      "کوئی بات نہیں 🙏 آپ کس دن اور کتنے بجے آ سکتے ہیں؟ اگر ابھی پکا نہیں ہے تو بتا دیں — ہم آپ سے دوبارہ کب بات کریں؟",
    "visit.callMoved":
      "📅 کال پر ہوئی بات کے مطابق آپ کی سائٹ وزٹ اب {day}، {time} پر ہے۔{projectLine}\nتصدیق کے لیے *ہاں* لکھیں، یا تاریخ بدلنے کے لیے *نہیں*۔",
    "visit.callConfirmed":
      "✅ آپ کی سائٹ وزٹ {day}، {time} کے لیے کنفرم ہے۔{projectLine}\nملتے ہیں! 🙏",
    "visit.callFollowUp":
      "ٹھیک ہے 🙏 ہم آپ سے {date} کے آس پاس رابطہ کریں گے۔ پہلے وزٹ کرنا ہو تو یہیں میسج کر دیں۔",
    "visit.callDeclined":
      "کال پر بات کرنے کا شکریہ 🙏 آپ کس دن اور کتنے بجے وزٹ کے لیے آ سکتے ہیں؟ یا بتا دیں ہم آپ سے دوبارہ کب بات کریں۔",
    "call.callback":
      "ٹھیک ہے 🙏 ہم آپ کو {when} کال کریں گے۔ کوئی اور وقت مناسب ہو تو یہیں بتا دیں۔",
    "call.whenToday": "آج {time} کے آس پاس",
    "call.whenTomorrow": "کل {time} کے آس پاس",
    "call.whenDate": "{date} کو {time} کے آس پاس",
    "call.dropped":
      "السلام علیکم{name}! ہماری کال بیچ میں کٹ گئی 🙏 کیا یہیں بات آگے بڑھائیں؟ سائٹ وزٹ کے لیے کون سا دن ٹھیک رہے گا؟",
    "call.interested":
      "السلام علیکم{name}! کال پر بات کرنے کا شکریہ 🙏 سائٹ وزٹ کے لیے کون سا دن اور وقت ٹھیک رہے گا؟",
    "call.notReached":
      "السلام علیکم{name}! ہم نے آپ کو پراپرٹی کے بارے میں کال کی تھی 🙏 آپ کس قسم کی پراپرٹی دیکھ رہے ہیں؟ یہیں جواب دے دیں۔",
    "ai.hold":
      "آپ کا میسج مل گیا ہے 🙏 ایک منٹ میں تفصیلات کے ساتھ جواب دیتے ہیں۔",
    "media.photosCaption": "{project} کی تصاویر 🏠",
    "media.brochureCaption": "{project} کا بروشر 📄",
    "media.altBrochure":
      "ابھی میرے پاس {project} کا بروشر نہیں ہے، لیکن {other} کا بروشر موجود ہے۔ کیا وہ بھیج دوں؟",
    "media.offerBoth": "تصاویر یا بروشر بھیجوں؟",
    "media.offerImages": "تصاویر بھیجوں؟",
    "media.offerBrochure": "بروشر بھیجوں؟",
    "referral.number":
      "{person} کا نمبر: {phone}\nآپ براہِ راست واٹس ایپ یا کال کر سکتے ہیں 🙂",
    "optout.ack":
      'ٹھیک ہے، اب ہم آپ کو میسج نہیں کریں گے۔ جب بھی ضرورت ہو یہاں "Hi" بھیج دیں 🙏',
    "followup.1":
      "السلام علیکم{name}! آپ کی پراپرٹی کی ضرورت کے بارے میں فالو اپ کر رہے ہیں۔ کیا آپ ابھی بھی دیکھ رہے ہیں؟ ہم مدد کے لیے حاضر ہیں۔",
    "followup.2":
      "السلام علیکم{name}، آپ کے لیے کچھ اچھے آپشنز تیار ہیں۔ کیا آپ سائٹ وزٹ بک کرنا چاہیں گے؟",
    "followup.3":
      "السلام علیکم{name}، آخری بار پوچھ رہے ہیں۔ ابھی مناسب وقت نہیں تو کوئی بات نہیں — جب بھی ضرورت ہو یہیں میسج کر دیں۔",
    "followup.4":
      "السلام علیکم{name}، اگر آپ ابھی بھی پراپرٹی دیکھ رہے ہیں تو بتائیں — ہم مدد کے لیے یہیں ہیں۔",
    "reengage.1":
      'السلام علیکم{name}! پچھلی بار آپ نے کہا تھا کہ ابھی مناسب وقت نہیں — کوئی بات نہیں 🙂 ہمارے پاس کچھ نئے آپشنز اور آفرز ہیں۔ دیکھنا ہو تو "ہاں" لکھیں۔',
    "reengage.2":
      "السلام علیکم{name}، بس خیریت پوچھنے کے لیے — کیا آپ ابھی پراپرٹی دیکھ رہے ہیں؟ کبھی بھی یہیں میسج کریں۔ (میسج بند کرنے کے لیے STOP لکھیں۔)",
    "followup.analyzer":
      "السلام علیکم{name}، کیا آپ کی پراپرٹی کی ضرورت پر بات آگے بڑھائیں؟",
    "followup.afterCallDate":
      "السلام علیکم{name}! آپ نے کہا تھا کہ ہم اس وقت کے آس پاس رابطہ کریں — کیا سائٹ وزٹ پلان کریں؟ آپ کے لیے کون سا دن ٹھیک رہے گا؟",
    "followup.afterCall":
      "السلام علیکم{name}! ہماری کال کے بعد فالو اپ کر رہے ہیں — کیا آپ سائٹ وزٹ پلان کرنا چاہیں گے؟ کون سا دن ٹھیک رہے گا؟",
    "quote.caption":
      "{project} — لاگت کی تفصیل {number}۔ سب ملا کر کل Rs. {total}",
    "voice.hello": "السلام علیکم{name}، میں {company} سے {agent} ہوں۔",
    "voice.confirm":
      "آپ کی سائٹ وزٹ{projectParen} {day}، {time} کے لیے بک ہے۔ تصدیق کے لیے کال کی ہے — کیا آپ آ سکیں گے؟ ہاں یا نہیں میں بتا دیں۔",
    "voice.confirmTentative":
      "آپ نے سائٹ وزٹ{projectParen} کے لیے ہاں کہا تھا۔ آپ کس دن اور کتنے بجے آنا چاہیں گے؟",
    "voice.reminder":
      "بس یاد دہانی کے لیے کال کی ہے — آپ کی سائٹ وزٹ{projectParen} آج {time} پر کنفرم ہے۔ کیا آپ آ رہے ہیں؟",
    "voice.enquiry":
      "آپ نے {project} کے بارے میں معلومات مانگی تھیں — کیا ابھی ایک منٹ بات ہو سکتی ہے؟",
    "voice.enquiryCold":
      "آپ کو ہماری پراپرٹیز کے بارے میں بتانے کے لیے کال کی ہے — کیا ابھی ایک منٹ بات ہو سکتی ہے؟",
  },

  Arabic: {
    "visit.intro": "مرحبًا{name}! ",
    "visit.introMissedCall":
      "مرحبًا{name}! اتصلنا بك لتأكيد زيارة الموقع لكن لم نتمكن من الوصول إليك 🙏\n\n",
    "visit.askDay":
      "ما اليوم والوقت المناسبان لك لزيارة الموقع{projectParen}؟ يمكنك الرد هنا.",
    "visit.scheduled":
      "زيارتك للموقع{projectParen} محددة يوم {day} الساعة {time}.\n\nهل ستحضر؟ للتأكيد اكتب *نعم*، أو اكتب *لا* لتغيير الموعد.",
    "visit.btnYes": "نعم، سأحضر ✅",
    "visit.btnNo": "لا، غيّر الموعد",
    "visit.ackYes":
      "شكرًا لك! تم تأكيد زيارتك يوم {day} الساعة {time}. نراك هناك 🙏",
    "visit.ackNo":
      "لا مشكلة 🙏 ما اليوم والوقت الآخران المناسبان لك للزيارة؟ وإن لم تكن متأكدًا بعد، أخبرني متى نتواصل معك.",
    "visit.callMoved":
      "📅 كما اتفقنا في المكالمة، تم نقل زيارتك للموقع إلى يوم {day} الساعة {time}.{projectLine}\nاكتب *نعم* للتأكيد، أو *لا* لتغيير الموعد.",
    "visit.callConfirmed":
      "✅ تم تأكيد زيارتك للموقع يوم {day} الساعة {time}.{projectLine}\nنراك هناك! 🙏",
    "visit.callFollowUp":
      "حسنًا 🙏 سنتواصل معك في حدود {date}. راسلنا هنا في أي وقت إذا رغبت في الزيارة قبل ذلك.",
    "visit.callDeclined":
      "شكرًا لوقتك في المكالمة 🙏 ما اليوم والوقت المناسبان لك للزيارة؟ أو أخبرني متى نتواصل معك.",
    "call.callback":
      "حسنًا 🙏 سنتصل بك {when}. إذا كان وقت آخر أنسب لك، فقط أخبرنا هنا.",
    "call.whenToday": "اليوم حوالي الساعة {time}",
    "call.whenTomorrow": "غدًا حوالي الساعة {time}",
    "call.whenDate": "يوم {date} حوالي الساعة {time}",
    "call.dropped":
      "مرحبًا{name}! انقطعت مكالمتنا 🙏 هل نكمل هنا؟ ما اليوم المناسب لك لزيارة الموقع؟",
    "call.interested":
      "مرحبًا{name}! شكرًا لحديثك معنا في المكالمة 🙏 ما اليوم والوقت المناسبان لك لزيارة الموقع؟",
    "call.notReached":
      "مرحبًا{name}! حاولنا الاتصال بك بخصوص بحثك عن عقار 🙏 ما نوع العقار الذي تبحث عنه؟ يمكنك الرد هنا في أي وقت.",
    "ai.hold": "وصلتنا رسالتك 🙏 سنرد عليك بالتفاصيل خلال دقيقة.",
    "media.photosCaption": "صور {project} 🏠",
    "media.brochureCaption": "كتيّب {project} 📄",
    "media.altBrochure":
      "لا يتوفر لدي كتيّب {project} حاليًا، لكن لدي كتيّب {other}. هل أرسله لك؟",
    "media.offerBoth": "هل أرسل الصور أو الكتيّب؟",
    "media.offerImages": "هل أرسل الصور؟",
    "media.offerBrochure": "هل أرسل الكتيّب؟",
    "referral.number":
      "رقم {person}: {phone}\nيمكنك التواصل مباشرة عبر واتساب أو الاتصال 🙂",
    "optout.ack":
      'حسنًا، لن نراسلك مرة أخرى. أرسل "Hi" هنا في أي وقت تحتاجنا 🙏',
    "followup.1":
      "مرحبًا{name}! نتابع معك بخصوص طلبك العقاري. هل ما زلت تبحث؟ يسعدنا مساعدتك.",
    "followup.2":
      "مرحبًا{name}، لدينا بعض الخيارات الجيدة الجاهزة لك. هل ترغب في حجز زيارة للموقع؟",
    "followup.3":
      "مرحبًا{name}، نتواصل معك للمرة الأخيرة. لا مشكلة إن لم يكن الوقت مناسبًا الآن — راسلنا هنا متى احتجت.",
    "followup.4":
      "مرحبًا{name}، أخبرنا إذا كنت لا تزال تبحث عن عقار — نحن هنا للمساعدة.",
    "reengage.1":
      'مرحبًا{name}! ذكرت في المرة السابقة أن الوقت غير مناسب — لا مشكلة 🙂 لدينا خيارات وعروض جديدة. اكتب "نعم" إذا أردت الاطلاع عليها.',
    "reengage.2":
      "مرحبًا{name}، نطمئن عليك — هل تبحث عن عقار الآن؟ راسلنا هنا في أي وقت. (اكتب STOP لإيقاف الرسائل.)",
    "followup.analyzer": "مرحبًا{name}، هل نكمل الحديث عن طلبك العقاري؟",
    "followup.afterCallDate":
      "مرحبًا{name}! طلبت منا التواصل معك في هذا الوقت تقريبًا — هل نرتب زيارتك للموقع؟ أي يوم يناسبك؟",
    "followup.afterCall":
      "مرحبًا{name}! نتابع معك بعد مكالمتنا — هل تود ترتيب زيارة للموقع؟ أي يوم يناسبك؟",
    "quote.caption":
      "{project} — كشف التكلفة {number}. الإجمالي الشامل Rs. {total}",
    "voice.hello": "مرحبًا{name}، معك {agent} من {company}.",
    "voice.confirm":
      "لقد حجزت زيارة للموقع{projectParen} يوم {day} الساعة {time}. أتصل للتأكيد — هل ستتمكن من الحضور؟ أجب بنعم أو لا من فضلك.",
    "voice.confirmTentative":
      "لقد أبديت اهتمامك بزيارة الموقع{projectParen}. ما اليوم والوقت المناسبان لك؟",
    "voice.reminder":
      "للتذكير فقط: زيارتك للموقع{projectParen} اليوم الساعة {time} وهي مؤكدة. هل ستحضر؟",
    "voice.enquiry": "لقد استفسرت عن {project} — هل الوقت مناسب للحديث لدقيقة؟",
    "voice.enquiryCold":
      "أتصل لأخبرك عن بعض العقارات المتوفرة لدينا — هل الوقت مناسب للحديث لدقيقة؟",
  },

  Bangla: {
    "visit.intro": "নমস্কার{name}! ",
    "visit.introMissedCall":
      "নমস্কার{name}! আপনার সাইট ভিজিট কনফার্ম করতে আমরা ফোন করেছিলাম, কিন্তু কথা হয়নি 🙏\n\n",
    "visit.askDay":
      "সাইট ভিজিটের{projectParen} জন্য কোন দিন আর কখন আসতে চান? এখানেই উত্তর দিন।",
    "visit.scheduled":
      "আপনার সাইট ভিজিট{projectParen} {day}, {time}-এ নির্ধারিত।\n\nআপনি কি আসছেন? কনফার্ম করতে *হ্যাঁ* লিখুন, সময় বদলাতে চাইলে *না* লিখুন।",
    "visit.btnYes": "হ্যাঁ, কনফার্ম ✅",
    "visit.btnNo": "না, তারিখ বদলান",
    "visit.ackYes":
      "ধন্যবাদ! আপনার ভিজিট {day}, {time}-এ কনফার্ম হয়েছে। দেখা হবে 🙏",
    "visit.ackNo":
      "কোনো সমস্যা নেই 🙏 অন্য কোন দিন আর কখন আপনার সুবিধা হবে? এখনও ঠিক না থাকলে বলুন, আমরা কবে আবার যোগাযোগ করব।",
    "visit.callMoved":
      "📅 ফোনে কথা অনুযায়ী আপনার সাইট ভিজিট এখন {day}, {time}-এ।{projectLine}\nকনফার্ম করতে *হ্যাঁ* লিখুন, অথবা বদলাতে *না*।",
    "visit.callConfirmed":
      "✅ আপনার সাইট ভিজিট {day}, {time}-এ কনফার্ম।{projectLine}\nদেখা হবে! 🙏",
    "visit.callFollowUp":
      "ঠিক আছে 🙏 আমরা {date}-এর কাছাকাছি আপনার সাথে যোগাযোগ করব। তার আগে ভিজিট করতে চাইলে এখানে মেসেজ করুন।",
    "visit.callDeclined":
      "ফোনে সময় দেওয়ার জন্য ধন্যবাদ 🙏 অন্য কোন দিন আর কখন ভিজিটে আসতে পারবেন? অথবা বলুন আমরা কবে আবার যোগাযোগ করব।",
    "call.callback":
      "ঠিক আছে 🙏 আমরা আপনাকে {when} ফোন করব। অন্য সময় সুবিধা হলে এখানে জানান।",
    "call.whenToday": "আজ {time} নাগাদ",
    "call.whenTomorrow": "আগামীকাল {time} নাগাদ",
    "call.whenDate": "{date} {time} নাগাদ",
    "call.dropped":
      "নমস্কার{name}! আমাদের ফোন কল মাঝপথে কেটে গেছে 🙏 এখানে কথা চালিয়ে যাই? সাইট ভিজিটের জন্য কোন দিন সুবিধা হবে?",
    "call.interested":
      "নমস্কার{name}! ফোনে কথা বলার জন্য ধন্যবাদ 🙏 সাইট ভিজিটের জন্য কোন দিন আর সময় সুবিধা হবে?",
    "call.notReached":
      "নমস্কার{name}! আপনার প্রপার্টি খোঁজার ব্যাপারে আমরা ফোন করেছিলাম 🙏 আপনি কী ধরনের প্রপার্টি খুঁজছেন? যেকোনো সময় এখানে উত্তর দিন।",
    "ai.hold": "আপনার মেসেজ পেয়েছি 🙏 এক মিনিটের মধ্যে বিস্তারিত জানাচ্ছি।",
    "media.photosCaption": "{project}-এর ছবি 🏠",
    "media.brochureCaption": "{project}-এর ব্রোশিওর 📄",
    "media.altBrochure":
      "এই মুহূর্তে {project}-এর ব্রোশিওর আমার কাছে নেই, তবে {other}-এর ব্রোশিওর আছে। সেটা পাঠাব?",
    "media.offerBoth": "ছবি বা ব্রোশিওর পাঠাব?",
    "media.offerImages": "ছবি পাঠাব?",
    "media.offerBrochure": "ব্রোশিওর পাঠাব?",
    "referral.number":
      "{person}-এর নম্বর: {phone}\nসরাসরি WhatsApp বা ফোন করতে পারেন 🙂",
    "optout.ack":
      'ঠিক আছে, আমরা আর মেসেজ করব না। দরকার হলে যেকোনো সময় এখানে "Hi" পাঠান 🙏',
    "followup.1":
      "নমস্কার{name}! আপনার প্রপার্টির প্রয়োজন নিয়ে খোঁজ নিচ্ছি। আপনি কি এখনও খুঁজছেন? আমরা সাহায্য করতে প্রস্তুত।",
    "followup.2":
      "নমস্কার{name}, আপনার জন্য কিছু ভালো অপশন তৈরি আছে। সাইট ভিজিট বুক করতে চান?",
    "followup.3":
      "নমস্কার{name}, শেষবারের মতো জিজ্ঞেস করছি। এখন সময় না হলে কোনো সমস্যা নেই — দরকার হলে এখানে মেসেজ করবেন।",
    "followup.4":
      "নমস্কার{name}, এখনও প্রপার্টি খুঁজলে জানাবেন — আমরা সাহায্যের জন্য আছি।",
    "reengage.1":
      'নমস্কার{name}! আগেরবার বলেছিলেন এখন ঠিক সময় নয় — কোনো সমস্যা নেই 🙂 আমাদের কাছে কিছু নতুন অপশন আর অফার আছে। দেখতে চাইলে "হ্যাঁ" লিখুন।',
    "reengage.2":
      "নমস্কার{name}, খোঁজ নিচ্ছি — এখন কি প্রপার্টি খুঁজছেন? যেকোনো সময় এখানে মেসেজ করুন। (মেসেজ বন্ধ করতে STOP লিখুন।)",
    "followup.analyzer":
      "নমস্কার{name}, আপনার প্রপার্টির প্রয়োজন নিয়ে কি কথা এগোব?",
    "followup.afterCallDate":
      "নমস্কার{name}! আপনি এই সময় নাগাদ যোগাযোগ করতে বলেছিলেন — সাইট ভিজিটের পরিকল্পনা করি? কোন দিন আপনার সুবিধা হবে?",
    "followup.afterCall":
      "নমস্কার{name}! আমাদের ফোনালাপের পর খোঁজ নিচ্ছি — সাইট ভিজিটের পরিকল্পনা করতে চান? কোন দিন সুবিধা হবে?",
    "quote.caption":
      "{project} — কস্ট শিট {number}। সব মিলিয়ে মোট Rs. {total}",
    "voice.hello": "নমস্কার{name}, আমি {company} থেকে {agent} বলছি।",
    "voice.confirm":
      "আপনার সাইট ভিজিট{projectParen} {day}, {time}-এ বুক করা আছে। কনফার্ম করতে ফোন করেছি — আপনি কি আসতে পারবেন? হ্যাঁ বা না বলুন।",
    "voice.confirmTentative":
      "আপনি সাইট ভিজিটে{projectParen} আগ্রহ দেখিয়েছিলেন। কোন দিন আর কখন আসতে চান?",
    "voice.reminder":
      "শুধু মনে করিয়ে দিতে ফোন করলাম — আপনার সাইট ভিজিট{projectParen} আজ {time}-এ কনফার্ম। আপনি কি আসছেন?",
    "voice.enquiry":
      "আপনি {project} নিয়ে খোঁজ নিয়েছিলেন — এখন কি এক মিনিট কথা বলা যাবে?",
    "voice.enquiryCold":
      "আমাদের কিছু প্রপার্টির কথা জানাতে ফোন করেছি — এখন কি এক মিনিট কথা বলা যাবে?",
  },

  Marathi: {
    "visit.intro": "नमस्कार{name}! ",
    "visit.introMissedCall":
      "नमस्कार{name}! तुमची साइट व्हिजिट कन्फर्म करण्यासाठी आम्ही कॉल केला होता, पण बोलणं होऊ शकलं नाही 🙏\n\n",
    "visit.askDay":
      "साइट व्हिजिटसाठी{projectParen} कोणता दिवस आणि किती वाजता यायला आवडेल? इथेच उत्तर द्या.",
    "visit.scheduled":
      "तुमची साइट व्हिजिट{projectParen} {day}, {time} ला ठरली आहे.\n\nतुम्ही येत आहात का? कन्फर्म करण्यासाठी *हो* लिहा, वेळ बदलायची असल्यास *नाही* लिहा.",
    "visit.btnYes": "हो, कन्फर्म ✅",
    "visit.btnNo": "नाही, तारीख बदला",
    "visit.ackYes":
      "धन्यवाद! तुमची व्हिजिट {day}, {time} साठी कन्फर्म झाली आहे. भेटूया 🙏",
    "visit.ackNo":
      "काही हरकत नाही 🙏 दुसरा कोणता दिवस आणि वेळ तुम्हाला सोयीची आहे? अजून नक्की नसेल तर सांगा — आम्ही पुन्हा कधी संपर्क करू?",
    "visit.callMoved":
      "📅 कॉलवर ठरल्याप्रमाणे तुमची साइट व्हिजिट आता {day}, {time} ला आहे.{projectLine}\nकन्फर्म करण्यासाठी *हो* लिहा, किंवा बदलण्यासाठी *नाही*.",
    "visit.callConfirmed":
      "✅ तुमची साइट व्हिजिट {day}, {time} साठी कन्फर्म आहे.{projectLine}\nभेटूया! 🙏",
    "visit.callFollowUp":
      "ठीक आहे 🙏 आम्ही {date} च्या आसपास तुमच्याशी संपर्क करू. आधी व्हिजिट करायची असल्यास इथे मेसेज करा.",
    "visit.callDeclined":
      "कॉलवर वेळ दिल्याबद्दल धन्यवाद 🙏 व्हिजिटसाठी दुसरा कोणता दिवस आणि वेळ सोयीची आहे? किंवा सांगा आम्ही पुन्हा कधी संपर्क करू.",
    "call.callback":
      "ठीक आहे 🙏 आम्ही तुम्हाला {when} कॉल करू. दुसरी वेळ सोयीची असल्यास इथे सांगा.",
    "call.whenToday": "आज {time} च्या आसपास",
    "call.whenTomorrow": "उद्या {time} च्या आसपास",
    "call.whenDate": "{date} रोजी {time} च्या आसपास",
    "call.dropped":
      "नमस्कार{name}! आपला कॉल मध्येच कट झाला 🙏 इथेच बोलणं पुढे नेऊया का? साइट व्हिजिटसाठी कोणता दिवस सोयीचा आहे?",
    "call.interested":
      "नमस्कार{name}! कॉलवर बोलल्याबद्दल धन्यवाद 🙏 साइट व्हिजिटसाठी कोणता दिवस आणि वेळ सोयीची आहे?",
    "call.notReached":
      "नमस्कार{name}! तुमच्या प्रॉपर्टीच्या शोधाबद्दल आम्ही कॉल केला होता 🙏 तुम्ही कोणत्या प्रकारची प्रॉपर्टी शोधत आहात? कधीही इथे उत्तर द्या.",
    "ai.hold": "तुमचा मेसेज मिळाला 🙏 एका मिनिटात माहितीसह उत्तर देतो.",
    "media.photosCaption": "{project} चे फोटो 🏠",
    "media.brochureCaption": "{project} चे ब्रोशर 📄",
    "media.altBrochure":
      "सध्या माझ्याकडे {project} चे ब्रोशर नाही, पण {other} चे ब्रोशर आहे. ते पाठवू का?",
    "media.offerBoth": "फोटो किंवा ब्रोशर पाठवू का?",
    "media.offerImages": "फोटो पाठवू का?",
    "media.offerBrochure": "ब्रोशर पाठवू का?",
    "referral.number":
      "{person} यांचा नंबर: {phone}\nतुम्ही थेट WhatsApp किंवा कॉल करू शकता 🙂",
    "optout.ack":
      'ठीक आहे, आम्ही आता तुम्हाला मेसेज करणार नाही. कधीही गरज लागल्यास इथे "Hi" पाठवा 🙏',
    "followup.1":
      "नमस्कार{name}! तुमच्या प्रॉपर्टीच्या गरजेबद्दल फॉलो-अप करत आहोत. तुम्ही अजून शोधत आहात का? मदतीसाठी आम्ही तयार आहोत.",
    "followup.2":
      "नमस्कार{name}, तुमच्यासाठी काही चांगले पर्याय तयार आहेत. साइट व्हिजिट बुक करायची आहे का?",
    "followup.3":
      "नमस्कार{name}, शेवटचं विचारत आहोत. आत्ता योग्य वेळ नसेल तर हरकत नाही — गरज लागल्यास इथे मेसेज करा.",
    "followup.4":
      "नमस्कार{name}, तुम्ही अजून प्रॉपर्टी शोधत असाल तर कळवा — आम्ही मदतीसाठी इथे आहोत.",
    "reengage.1":
      'नमस्कार{name}! मागच्या वेळी तुम्ही म्हणाला होतात की आत्ता योग्य वेळ नाही — काही हरकत नाही 🙂 आमच्याकडे काही नवीन पर्याय आणि ऑफर्स आहेत. पाहायचे असल्यास "हो" लिहा.',
    "reengage.2":
      "नमस्कार{name}, सहज विचारपूस — तुम्ही आता प्रॉपर्टी शोधत आहात का? कधीही इथे मेसेज करा. (मेसेज बंद करण्यासाठी STOP लिहा.)",
    "followup.analyzer":
      "नमस्कार{name}, तुमच्या प्रॉपर्टीच्या गरजेबद्दल पुढे बोलूया का?",
    "followup.afterCallDate":
      "नमस्कार{name}! तुम्ही याच सुमारास संपर्क करायला सांगितले होते — साइट व्हिजिटचे नियोजन करूया का? तुमच्यासाठी कोणता दिवस सोयीचा आहे?",
    "followup.afterCall":
      "नमस्कार{name}! आपल्या कॉलनंतर फॉलो-अप करत आहोत — साइट व्हिजिटचे नियोजन करायचे का? कोणता दिवस सोयीचा आहे?",
    "quote.caption":
      "{project} — कॉस्ट शीट {number}. सर्व मिळून एकूण Rs. {total}",
    "voice.hello": "नमस्कार{name}, मी {company} मधून {agent}.",
    "voice.confirm":
      "तुमची साइट व्हिजिट{projectParen} {day}, {time} साठी बुक आहे. कन्फर्म करण्यासाठी कॉल केला आहे — तुम्ही येऊ शकाल का? हो किंवा नाही सांगा.",
    "voice.confirmTentative":
      "तुम्ही साइट व्हिजिटसाठी{projectParen} हो म्हणाला होतात. कोणत्या दिवशी आणि किती वाजता यायला आवडेल?",
    "voice.reminder":
      "फक्त आठवण करून देण्यासाठी कॉल केला — तुमची साइट व्हिजिट{projectParen} आज {time} ला कन्फर्म आहे. तुम्ही येत आहात ना?",
    "voice.enquiry":
      "तुम्ही {project} बद्दल चौकशी केली होती — आत्ता एक मिनिट बोलता येईल का?",
    "voice.enquiryCold":
      "आमच्या काही प्रॉपर्टीजबद्दल सांगण्यासाठी कॉल केला आहे — आत्ता एक मिनिट बोलता येईल का?",
  },

  Gujarati: {
    "visit.intro": "નમસ્તે{name}! ",
    "visit.introMissedCall":
      "નમસ્તે{name}! તમારી સાઇટ વિઝિટ કન્ફર્મ કરવા અમે કૉલ કર્યો હતો, પણ વાત થઈ શકી નહીં 🙏\n\n",
    "visit.askDay":
      "સાઇટ વિઝિટ{projectParen} માટે તમને કયો દિવસ અને કેટલા વાગ્યે આવવું ગમશે? અહીં જ જવાબ આપો.",
    "visit.scheduled":
      "તમારી સાઇટ વિઝિટ{projectParen} {day}, {time} એ નક્કી છે.\n\nશું તમે આવો છો? કન્ફર્મ કરવા *હા* લખો, સમય બદલવો હોય તો *ના* લખો.",
    "visit.btnYes": "હા, કન્ફર્મ ✅",
    "visit.btnNo": "ના, તારીખ બદલો",
    "visit.ackYes":
      "આભાર! તમારી વિઝિટ {day}, {time} માટે કન્ફર્મ થઈ ગઈ છે. મળીએ 🙏",
    "visit.ackNo":
      "કોઈ વાંધો નહીં 🙏 બીજો કયો દિવસ અને સમય તમને અનુકૂળ છે? હજુ નક્કી ન હોય તો કહો — અમે ફરી ક્યારે સંપર્ક કરીએ?",
    "visit.callMoved":
      "📅 કૉલ પર થયેલી વાત મુજબ તમારી સાઇટ વિઝિટ હવે {day}, {time} એ છે.{projectLine}\nકન્ફર્મ કરવા *હા* લખો, અથવા બદલવા *ના*.",
    "visit.callConfirmed":
      "✅ તમારી સાઇટ વિઝિટ {day}, {time} માટે કન્ફર્મ છે.{projectLine}\nમળીએ! 🙏",
    "visit.callFollowUp":
      "ઠીક છે 🙏 અમે {date} ની આસપાસ તમારો સંપર્ક કરીશું. પહેલાં વિઝિટ કરવી હોય તો અહીં મેસેજ કરો.",
    "visit.callDeclined":
      "કૉલ પર સમય આપવા બદલ આભાર 🙏 વિઝિટ માટે બીજો કયો દિવસ અને સમય અનુકૂળ છે? અથવા કહો અમે ફરી ક્યારે સંપર્ક કરીએ.",
    "call.callback":
      "ઠીક છે 🙏 અમે તમને {when} કૉલ કરીશું. બીજો સમય અનુકૂળ હોય તો અહીં જણાવો.",
    "call.whenToday": "આજે {time} આસપાસ",
    "call.whenTomorrow": "આવતીકાલે {time} આસપાસ",
    "call.whenDate": "{date} ના રોજ {time} આસપાસ",
    "call.dropped":
      "નમસ્તે{name}! આપણો કૉલ વચ્ચે કપાઈ ગયો 🙏 અહીં જ વાત આગળ વધારીએ? સાઇટ વિઝિટ માટે કયો દિવસ અનુકૂળ રહેશે?",
    "call.interested":
      "નમસ્તે{name}! કૉલ પર વાત કરવા બદલ આભાર 🙏 સાઇટ વિઝિટ માટે કયો દિવસ અને સમય અનુકૂળ રહેશે?",
    "call.notReached":
      "નમસ્તે{name}! તમારી પ્રોપર્ટીની શોધ વિશે અમે કૉલ કર્યો હતો 🙏 તમે કેવા પ્રકારની પ્રોપર્ટી શોધો છો? ગમે ત્યારે અહીં જવાબ આપો.",
    "ai.hold":
      "તમારો મેસેજ મળી ગયો છે 🙏 એક મિનિટમાં વિગતો સાથે જવાબ આપીએ છીએ.",
    "media.photosCaption": "{project} ના ફોટા 🏠",
    "media.brochureCaption": "{project} નું બ્રોશર 📄",
    "media.altBrochure":
      "અત્યારે મારી પાસે {project} નું બ્રોશર નથી, પણ {other} નું બ્રોશર છે. એ મોકલું?",
    "media.offerBoth": "ફોટા કે બ્રોશર મોકલું?",
    "media.offerImages": "ફોટા મોકલું?",
    "media.offerBrochure": "બ્રોશર મોકલું?",
    "referral.number":
      "{person} નો નંબર: {phone}\nતમે સીધો WhatsApp અથવા કૉલ કરી શકો છો 🙂",
    "optout.ack":
      'ઠીક છે, હવે અમે તમને મેસેજ નહીં કરીએ. ક્યારેય જરૂર પડે તો અહીં "Hi" મોકલો 🙏',
    "followup.1":
      "નમસ્તે{name}! તમારી પ્રોપર્ટીની જરૂરિયાત વિશે ફોલો-અપ કરીએ છીએ. શું તમે હજુ શોધો છો? મદદ માટે અમે તૈયાર છીએ.",
    "followup.2":
      "નમસ્તે{name}, તમારા માટે કેટલાક સારા વિકલ્પો તૈયાર છે. શું તમે સાઇટ વિઝિટ બુક કરવા માંગો છો?",
    "followup.3":
      "નમસ્તે{name}, છેલ્લી વાર પૂછીએ છીએ. અત્યારે યોગ્ય સમય ન હોય તો વાંધો નહીં — જરૂર પડે ત્યારે અહીં મેસેજ કરજો.",
    "followup.4":
      "નમસ્તે{name}, તમે હજુ પ્રોપર્ટી શોધતા હો તો જણાવો — અમે મદદ માટે અહીં છીએ.",
    "reengage.1":
      'નમસ્તે{name}! ગયા વખતે તમે કહ્યું હતું કે અત્યારે યોગ્ય સમય નથી — કોઈ વાંધો નહીં 🙂 અમારી પાસે કેટલાક નવા વિકલ્પો અને ઑફર્સ છે. જોવા હોય તો "હા" લખો.',
    "reengage.2":
      "નમસ્તે{name}, ખાલી ખબર પૂછવા — શું તમે હવે પ્રોપર્ટી શોધો છો? ગમે ત્યારે અહીં મેસેજ કરો. (મેસેજ બંધ કરવા STOP લખો.)",
    "followup.analyzer":
      "નમસ્તે{name}, તમારી પ્રોપર્ટીની જરૂરિયાત વિશે આગળ વાત કરીએ?",
    "followup.afterCallDate":
      "નમસ્તે{name}! તમે આ સમયની આસપાસ સંપર્ક કરવા કહ્યું હતું — સાઇટ વિઝિટ પ્લાન કરીએ? તમારા માટે કયો દિવસ અનુકૂળ રહેશે?",
    "followup.afterCall":
      "નમસ્તે{name}! આપણા કૉલ પછી ફોલો-અપ કરીએ છીએ — શું તમે સાઇટ વિઝિટ પ્લાન કરવા માંગો છો? કયો દિવસ અનુકૂળ રહેશે?",
    "quote.caption":
      "{project} — કોસ્ટ શીટ {number}. બધું મળીને કુલ Rs. {total}",
    "voice.hello": "નમસ્તે{name}, હું {company} માંથી {agent}.",
    "voice.confirm":
      "તમારી સાઇટ વિઝિટ{projectParen} {day}, {time} માટે બુક છે. કન્ફર્મ કરવા કૉલ કર્યો છે — તમે આવી શકશો? હા કે ના કહો.",
    "voice.confirmTentative":
      "તમે સાઇટ વિઝિટ{projectParen} માટે હા કહી હતી. તમને કયો દિવસ અને કેટલા વાગ્યે આવવું ગમશે?",
    "voice.reminder":
      "ફક્ત યાદ અપાવવા કૉલ કર્યો — તમારી સાઇટ વિઝિટ{projectParen} આજે {time} એ કન્ફર્મ છે. તમે આવો છો ને?",
    "voice.enquiry":
      "તમે {project} વિશે પૂછપરછ કરી હતી — શું અત્યારે એક મિનિટ વાત થઈ શકે?",
    "voice.enquiryCold":
      "અમારી કેટલીક પ્રોપર્ટી વિશે જણાવવા કૉલ કર્યો છે — શું અત્યારે એક મિનિટ વાત થઈ શકે?",
  },

  Punjabi: {
    "visit.intro": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ",
    "visit.introMissedCall":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਅਸੀਂ ਤੁਹਾਡੀ ਸਾਈਟ ਵਿਜ਼ਿਟ ਕਨਫਰਮ ਕਰਨ ਲਈ ਕਾਲ ਕੀਤੀ ਸੀ, ਪਰ ਗੱਲ ਨਹੀਂ ਹੋ ਸਕੀ 🙏\n\n",
    "visit.askDay":
      "ਸਾਈਟ ਵਿਜ਼ਿਟ{projectParen} ਲਈ ਤੁਸੀਂ ਕਿਹੜੇ ਦਿਨ ਅਤੇ ਕਿੰਨੇ ਵਜੇ ਆਉਣਾ ਚਾਹੋਗੇ? ਇੱਥੇ ਹੀ ਜਵਾਬ ਦਿਓ।",
    "visit.scheduled":
      "ਤੁਹਾਡੀ ਸਾਈਟ ਵਿਜ਼ਿਟ{projectParen} {day}, {time} ਤੇ ਤੈਅ ਹੈ।\n\nਕੀ ਤੁਸੀਂ ਆ ਰਹੇ ਹੋ? ਕਨਫਰਮ ਕਰਨ ਲਈ *ਹਾਂ* ਲਿਖੋ, ਸਮਾਂ ਬਦਲਣਾ ਹੋਵੇ ਤਾਂ *ਨਹੀਂ* ਲਿਖੋ।",
    "visit.btnYes": "ਹਾਂ, ਕਨਫਰਮ ✅",
    "visit.btnNo": "ਨਹੀਂ, ਤਾਰੀਖ ਬਦਲੋ",
    "visit.ackYes":
      "ਧੰਨਵਾਦ! ਤੁਹਾਡੀ ਵਿਜ਼ਿਟ {day}, {time} ਲਈ ਕਨਫਰਮ ਹੋ ਗਈ ਹੈ। ਮਿਲਦੇ ਹਾਂ 🙏",
    "visit.ackNo":
      "ਕੋਈ ਗੱਲ ਨਹੀਂ 🙏 ਹੋਰ ਕਿਹੜਾ ਦਿਨ ਅਤੇ ਸਮਾਂ ਤੁਹਾਡੇ ਲਈ ਠੀਕ ਹੈ? ਜੇ ਅਜੇ ਪੱਕਾ ਨਹੀਂ ਤਾਂ ਦੱਸੋ — ਅਸੀਂ ਤੁਹਾਡੇ ਨਾਲ ਦੁਬਾਰਾ ਕਦੋਂ ਗੱਲ ਕਰੀਏ?",
    "visit.callMoved":
      "📅 ਕਾਲ ਤੇ ਹੋਈ ਗੱਲ ਮੁਤਾਬਕ ਤੁਹਾਡੀ ਸਾਈਟ ਵਿਜ਼ਿਟ ਹੁਣ {day}, {time} ਤੇ ਹੈ।{projectLine}\nਕਨਫਰਮ ਕਰਨ ਲਈ *ਹਾਂ* ਲਿਖੋ, ਜਾਂ ਬਦਲਣ ਲਈ *ਨਹੀਂ*।",
    "visit.callConfirmed":
      "✅ ਤੁਹਾਡੀ ਸਾਈਟ ਵਿਜ਼ਿਟ {day}, {time} ਲਈ ਕਨਫਰਮ ਹੈ।{projectLine}\nਮਿਲਦੇ ਹਾਂ! 🙏",
    "visit.callFollowUp":
      "ਠੀਕ ਹੈ 🙏 ਅਸੀਂ {date} ਦੇ ਆਸ-ਪਾਸ ਤੁਹਾਡੇ ਨਾਲ ਸੰਪਰਕ ਕਰਾਂਗੇ। ਪਹਿਲਾਂ ਵਿਜ਼ਿਟ ਕਰਨੀ ਹੋਵੇ ਤਾਂ ਇੱਥੇ ਮੈਸੇਜ ਕਰੋ।",
    "visit.callDeclined":
      "ਕਾਲ ਤੇ ਸਮਾਂ ਦੇਣ ਲਈ ਧੰਨਵਾਦ 🙏 ਵਿਜ਼ਿਟ ਲਈ ਹੋਰ ਕਿਹੜਾ ਦਿਨ ਅਤੇ ਸਮਾਂ ਠੀਕ ਹੈ? ਜਾਂ ਦੱਸੋ ਅਸੀਂ ਦੁਬਾਰਾ ਕਦੋਂ ਗੱਲ ਕਰੀਏ।",
    "call.callback":
      "ਠੀਕ ਹੈ 🙏 ਅਸੀਂ ਤੁਹਾਨੂੰ {when} ਕਾਲ ਕਰਾਂਗੇ। ਹੋਰ ਸਮਾਂ ਠੀਕ ਹੋਵੇ ਤਾਂ ਇੱਥੇ ਦੱਸੋ।",
    "call.whenToday": "ਅੱਜ {time} ਦੇ ਆਸ-ਪਾਸ",
    "call.whenTomorrow": "ਕੱਲ੍ਹ {time} ਦੇ ਆਸ-ਪਾਸ",
    "call.whenDate": "{date} ਨੂੰ {time} ਦੇ ਆਸ-ਪਾਸ",
    "call.dropped":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਸਾਡੀ ਕਾਲ ਵਿੱਚੋਂ ਕੱਟ ਗਈ 🙏 ਕੀ ਇੱਥੇ ਹੀ ਗੱਲ ਅੱਗੇ ਵਧਾਈਏ? ਸਾਈਟ ਵਿਜ਼ਿਟ ਲਈ ਕਿਹੜਾ ਦਿਨ ਠੀਕ ਰਹੇਗਾ?",
    "call.interested":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਕਾਲ ਤੇ ਗੱਲ ਕਰਨ ਲਈ ਧੰਨਵਾਦ 🙏 ਸਾਈਟ ਵਿਜ਼ਿਟ ਲਈ ਕਿਹੜਾ ਦਿਨ ਅਤੇ ਸਮਾਂ ਠੀਕ ਰਹੇਗਾ?",
    "call.notReached":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਅਸੀਂ ਤੁਹਾਨੂੰ ਪ੍ਰਾਪਰਟੀ ਬਾਰੇ ਕਾਲ ਕੀਤੀ ਸੀ 🙏 ਤੁਸੀਂ ਕਿਸ ਤਰ੍ਹਾਂ ਦੀ ਪ੍ਰਾਪਰਟੀ ਲੱਭ ਰਹੇ ਹੋ? ਕਦੇ ਵੀ ਇੱਥੇ ਜਵਾਬ ਦਿਓ।",
    "ai.hold":
      "ਤੁਹਾਡਾ ਮੈਸੇਜ ਮਿਲ ਗਿਆ ਹੈ 🙏 ਇੱਕ ਮਿੰਟ ਵਿੱਚ ਵੇਰਵਿਆਂ ਨਾਲ ਜਵਾਬ ਦਿੰਦੇ ਹਾਂ।",
    "media.photosCaption": "{project} ਦੀਆਂ ਫੋਟੋਆਂ 🏠",
    "media.brochureCaption": "{project} ਦਾ ਬਰੋਸ਼ਰ 📄",
    "media.altBrochure":
      "ਹੁਣ ਮੇਰੇ ਕੋਲ {project} ਦਾ ਬਰੋਸ਼ਰ ਨਹੀਂ ਹੈ, ਪਰ {other} ਦਾ ਬਰੋਸ਼ਰ ਹੈ। ਕੀ ਉਹ ਭੇਜ ਦਿਆਂ?",
    "media.offerBoth": "ਫੋਟੋਆਂ ਜਾਂ ਬਰੋਸ਼ਰ ਭੇਜਾਂ?",
    "media.offerImages": "ਫੋਟੋਆਂ ਭੇਜਾਂ?",
    "media.offerBrochure": "ਬਰੋਸ਼ਰ ਭੇਜਾਂ?",
    "referral.number":
      "{person} ਦਾ ਨੰਬਰ: {phone}\nਤੁਸੀਂ ਸਿੱਧਾ WhatsApp ਜਾਂ ਕਾਲ ਕਰ ਸਕਦੇ ਹੋ 🙂",
    "optout.ack":
      'ਠੀਕ ਹੈ, ਹੁਣ ਅਸੀਂ ਤੁਹਾਨੂੰ ਮੈਸੇਜ ਨਹੀਂ ਕਰਾਂਗੇ। ਕਦੇ ਵੀ ਲੋੜ ਹੋਵੇ ਤਾਂ ਇੱਥੇ "Hi" ਭੇਜੋ 🙏',
    "followup.1":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਤੁਹਾਡੀ ਪ੍ਰਾਪਰਟੀ ਦੀ ਲੋੜ ਬਾਰੇ ਫਾਲੋ-ਅੱਪ ਕਰ ਰਹੇ ਹਾਂ। ਕੀ ਤੁਸੀਂ ਅਜੇ ਵੀ ਲੱਭ ਰਹੇ ਹੋ? ਅਸੀਂ ਮਦਦ ਲਈ ਤਿਆਰ ਹਾਂ।",
    "followup.2":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}, ਤੁਹਾਡੇ ਲਈ ਕੁਝ ਵਧੀਆ ਵਿਕਲਪ ਤਿਆਰ ਹਨ। ਕੀ ਤੁਸੀਂ ਸਾਈਟ ਵਿਜ਼ਿਟ ਬੁੱਕ ਕਰਨਾ ਚਾਹੋਗੇ?",
    "followup.3":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}, ਆਖਰੀ ਵਾਰ ਪੁੱਛ ਰਹੇ ਹਾਂ। ਜੇ ਹੁਣ ਠੀਕ ਸਮਾਂ ਨਹੀਂ ਤਾਂ ਕੋਈ ਗੱਲ ਨਹੀਂ — ਜਦੋਂ ਵੀ ਲੋੜ ਹੋਵੇ ਇੱਥੇ ਮੈਸੇਜ ਕਰੋ।",
    "followup.4":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}, ਜੇ ਤੁਸੀਂ ਅਜੇ ਵੀ ਪ੍ਰਾਪਰਟੀ ਲੱਭ ਰਹੇ ਹੋ ਤਾਂ ਦੱਸੋ — ਅਸੀਂ ਮਦਦ ਲਈ ਇੱਥੇ ਹਾਂ।",
    "reengage.1":
      'ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਪਿਛਲੀ ਵਾਰ ਤੁਸੀਂ ਕਿਹਾ ਸੀ ਕਿ ਹੁਣ ਠੀਕ ਸਮਾਂ ਨਹੀਂ — ਕੋਈ ਗੱਲ ਨਹੀਂ 🙂 ਸਾਡੇ ਕੋਲ ਕੁਝ ਨਵੇਂ ਵਿਕਲਪ ਅਤੇ ਆਫ਼ਰ ਹਨ। ਦੇਖਣੇ ਹੋਣ ਤਾਂ "ਹਾਂ" ਲਿਖੋ।',
    "reengage.2":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}, ਬੱਸ ਹਾਲ-ਚਾਲ ਪੁੱਛਣ ਲਈ — ਕੀ ਤੁਸੀਂ ਹੁਣ ਪ੍ਰਾਪਰਟੀ ਲੱਭ ਰਹੇ ਹੋ? ਕਦੇ ਵੀ ਇੱਥੇ ਮੈਸੇਜ ਕਰੋ। (ਮੈਸੇਜ ਬੰਦ ਕਰਨ ਲਈ STOP ਲਿਖੋ।)",
    "followup.analyzer":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}, ਕੀ ਤੁਹਾਡੀ ਪ੍ਰਾਪਰਟੀ ਦੀ ਲੋੜ ਬਾਰੇ ਗੱਲ ਅੱਗੇ ਵਧਾਈਏ?",
    "followup.afterCallDate":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਤੁਸੀਂ ਇਸ ਸਮੇਂ ਦੇ ਆਸ-ਪਾਸ ਸੰਪਰਕ ਕਰਨ ਲਈ ਕਿਹਾ ਸੀ — ਕੀ ਸਾਈਟ ਵਿਜ਼ਿਟ ਪਲਾਨ ਕਰੀਏ? ਤੁਹਾਡੇ ਲਈ ਕਿਹੜਾ ਦਿਨ ਠੀਕ ਰਹੇਗਾ?",
    "followup.afterCall":
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}! ਸਾਡੀ ਕਾਲ ਤੋਂ ਬਾਅਦ ਫਾਲੋ-ਅੱਪ ਕਰ ਰਹੇ ਹਾਂ — ਕੀ ਤੁਸੀਂ ਸਾਈਟ ਵਿਜ਼ਿਟ ਪਲਾਨ ਕਰਨਾ ਚਾਹੋਗੇ? ਕਿਹੜਾ ਦਿਨ ਠੀਕ ਰਹੇਗਾ?",
    "quote.caption":
      "{project} — ਕਾਸਟ ਸ਼ੀਟ {number}। ਸਭ ਮਿਲਾ ਕੇ ਕੁੱਲ Rs. {total}",
    "voice.hello": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name}, ਮੈਂ {company} ਤੋਂ {agent} ਹਾਂ।",
    "voice.confirm":
      "ਤੁਹਾਡੀ ਸਾਈਟ ਵਿਜ਼ਿਟ{projectParen} {day}, {time} ਲਈ ਬੁੱਕ ਹੈ। ਕਨਫਰਮ ਕਰਨ ਲਈ ਕਾਲ ਕੀਤੀ ਹੈ — ਕੀ ਤੁਸੀਂ ਆ ਸਕੋਗੇ? ਹਾਂ ਜਾਂ ਨਾ ਦੱਸੋ।",
    "voice.confirmTentative":
      "ਤੁਸੀਂ ਸਾਈਟ ਵਿਜ਼ਿਟ{projectParen} ਲਈ ਹਾਂ ਕਿਹਾ ਸੀ। ਤੁਸੀਂ ਕਿਹੜੇ ਦਿਨ ਅਤੇ ਕਿੰਨੇ ਵਜੇ ਆਉਣਾ ਚਾਹੋਗੇ?",
    "voice.reminder":
      "ਬੱਸ ਯਾਦ ਦਿਵਾਉਣ ਲਈ ਕਾਲ ਕੀਤੀ ਹੈ — ਤੁਹਾਡੀ ਸਾਈਟ ਵਿਜ਼ਿਟ{projectParen} ਅੱਜ {time} ਤੇ ਕਨਫਰਮ ਹੈ। ਕੀ ਤੁਸੀਂ ਆ ਰਹੇ ਹੋ?",
    "voice.enquiry":
      "ਤੁਸੀਂ {project} ਬਾਰੇ ਪੁੱਛਗਿੱਛ ਕੀਤੀ ਸੀ — ਕੀ ਹੁਣ ਇੱਕ ਮਿੰਟ ਗੱਲ ਹੋ ਸਕਦੀ ਹੈ?",
    "voice.enquiryCold":
      "ਤੁਹਾਨੂੰ ਸਾਡੀਆਂ ਕੁਝ ਪ੍ਰਾਪਰਟੀਆਂ ਬਾਰੇ ਦੱਸਣ ਲਈ ਕਾਲ ਕੀਤੀ ਹੈ — ਕੀ ਹੁਣ ਇੱਕ ਮਿੰਟ ਗੱਲ ਹੋ ਸਕਦੀ ਹੈ?",
  },

  Tamil: {
    "visit.intro": "வணக்கம்{name}! ",
    "visit.introMissedCall":
      "வணக்கம்{name}! உங்கள் சைட் விசிட்டை உறுதிப்படுத்த அழைத்தோம், ஆனால் பேச முடியவில்லை 🙏\n\n",
    "visit.askDay":
      "சைட் விசிட்டுக்கு{projectParen} எந்த நாள், எந்த நேரம் உங்களுக்கு வசதியாக இருக்கும்? இங்கேயே பதில் அனுப்புங்கள்.",
    "visit.scheduled":
      "உங்கள் சைட் விசிட்{projectParen} திட்டமிடப்பட்டுள்ளது: {day}, {time}.\n\nநீங்கள் வருகிறீர்களா? உறுதிப்படுத்த *ஆம்* என்றும், நேரத்தை மாற்ற *இல்லை* என்றும் எழுதுங்கள்.",
    "visit.btnYes": "ஆம், உறுதி ✅",
    "visit.btnNo": "இல்லை, தேதி மாற்று",
    "visit.ackYes":
      "நன்றி! உங்கள் விசிட் உறுதி செய்யப்பட்டது: {day}, {time}. அங்கே சந்திப்போம் 🙏",
    "visit.ackNo":
      "பரவாயில்லை 🙏 வேறு எந்த நாள், எந்த நேரம் உங்களுக்கு வசதியாக இருக்கும்? இன்னும் உறுதியாகவில்லை என்றால், நாங்கள் எப்போது தொடர்பு கொள்ளலாம் என்று சொல்லுங்கள்.",
    "visit.callMoved":
      "📅 அழைப்பில் பேசியபடி உங்கள் சைட் விசிட் இப்போது மாற்றப்பட்டுள்ளது: {day}, {time}.{projectLine}\nஉறுதிப்படுத்த *ஆம்* என்றும், மாற்ற *இல்லை* என்றும் எழுதுங்கள்.",
    "visit.callConfirmed":
      "✅ உங்கள் சைட் விசிட் உறுதி செய்யப்பட்டது: {day}, {time}.{projectLine}\nஅங்கே சந்திப்போம்! 🙏",
    "visit.callFollowUp":
      "சரி 🙏 {date} அளவில் உங்களைத் தொடர்பு கொள்கிறோம். அதற்கு முன் விசிட் செய்ய விரும்பினால் இங்கே மெசேஜ் செய்யுங்கள்.",
    "visit.callDeclined":
      "அழைப்பில் நேரம் ஒதுக்கியதற்கு நன்றி 🙏 விசிட்டுக்கு வேறு எந்த நாள், நேரம் வசதியாக இருக்கும்? அல்லது நாங்கள் எப்போது தொடர்பு கொள்ளலாம் என்று சொல்லுங்கள்.",
    "call.callback":
      "சரி 🙏 உங்களை {when} அழைக்கிறோம். வேறு நேரம் வசதியாக இருந்தால் இங்கே சொல்லுங்கள்.",
    "call.whenToday": "இன்று சுமார் {time}",
    "call.whenTomorrow": "நாளை சுமார் {time}",
    "call.whenDate": "{date} அன்று சுமார் {time}",
    "call.dropped":
      "வணக்கம்{name}! நம் அழைப்பு இடையில் துண்டிக்கப்பட்டது 🙏 இங்கேயே தொடரலாமா? சைட் விசிட்டுக்கு எந்த நாள் வசதியாக இருக்கும்?",
    "call.interested":
      "வணக்கம்{name}! அழைப்பில் எங்களுடன் பேசியதற்கு நன்றி 🙏 சைட் விசிட்டுக்கு எந்த நாள், எந்த நேரம் வசதியாக இருக்கும்?",
    "call.notReached":
      "வணக்கம்{name}! உங்கள் சொத்து தேடல் குறித்து உங்களை அழைக்க முயன்றோம் 🙏 நீங்கள் எந்த வகையான சொத்தைத் தேடுகிறீர்கள்? எப்போது வேண்டுமானாலும் இங்கே பதில் அனுப்புங்கள்.",
    "ai.hold":
      "உங்கள் மெசேஜ் கிடைத்தது 🙏 ஒரு நிமிடத்தில் விவரங்களுடன் பதில் அனுப்புகிறோம்.",
    "media.photosCaption": "{project} புகைப்படங்கள் 🏠",
    "media.brochureCaption": "{project} ப்ரோஷர் 📄",
    "media.altBrochure":
      "இப்போது என்னிடம் {project} ப்ரோஷர் இல்லை, ஆனால் {other} ப்ரோஷர் உள்ளது. அதை அனுப்பட்டுமா?",
    "media.offerBoth": "புகைப்படங்கள் அல்லது ப்ரோஷர் அனுப்பட்டுமா?",
    "media.offerImages": "புகைப்படங்கள் அனுப்பட்டுமா?",
    "media.offerBrochure": "ப்ரோஷர் அனுப்பட்டுமா?",
    "referral.number":
      "{person} அவர்களின் எண்: {phone}\nநேரடியாக WhatsApp அல்லது அழைக்கலாம் 🙂",
    "optout.ack":
      'சரி, இனி உங்களுக்கு மெசேஜ் அனுப்ப மாட்டோம். தேவைப்படும்போது இங்கே "Hi" அனுப்புங்கள் 🙏',
    "followup.1":
      "வணக்கம்{name}! உங்கள் சொத்துத் தேவை குறித்து தொடர்பு கொள்கிறோம். இன்னும் தேடுகிறீர்களா? உதவ தயாராக இருக்கிறோம்.",
    "followup.2":
      "வணக்கம்{name}, உங்களுக்காக சில நல்ல விருப்பங்கள் தயாராக உள்ளன. சைட் விசிட் புக் செய்ய விரும்புகிறீர்களா?",
    "followup.3":
      "வணக்கம்{name}, கடைசியாக ஒருமுறை கேட்கிறோம். இப்போது சரியான நேரம் இல்லையென்றால் பரவாயில்லை — தேவைப்படும்போது இங்கே மெசேஜ் செய்யுங்கள்.",
    "followup.4":
      "வணக்கம்{name}, இன்னும் சொத்து தேடுகிறீர்கள் என்றால் சொல்லுங்கள் — உதவ நாங்கள் இங்கே இருக்கிறோம்.",
    "reengage.1":
      'வணக்கம்{name}! கடந்த முறை இது சரியான நேரம் இல்லை என்று சொன்னீர்கள் — பரவாயில்லை 🙂 எங்களிடம் சில புதிய விருப்பங்களும் சலுகைகளும் உள்ளன. பார்க்க விரும்பினால் "ஆம்" என்று பதில் அனுப்புங்கள்.',
    "reengage.2":
      "வணக்கம்{name}, நலம் விசாரிக்கிறோம் — இப்போது சொத்து தேடுகிறீர்களா? எப்போது வேண்டுமானாலும் இங்கே மெசேஜ் செய்யுங்கள். (மெசேஜ்களை நிறுத்த STOP என்று அனுப்புங்கள்.)",
    "followup.analyzer":
      "வணக்கம்{name}, உங்கள் சொத்துத் தேவை குறித்து தொடர்ந்து பேசலாமா?",
    "followup.afterCallDate":
      "வணக்கம்{name}! இந்த நேரத்தில் தொடர்பு கொள்ளச் சொன்னீர்கள் — சைட் விசிட்டைத் திட்டமிடலாமா? உங்களுக்கு எந்த நாள் வசதி?",
    "followup.afterCall":
      "வணக்கம்{name}! நம் அழைப்பைத் தொடர்ந்து தொடர்பு கொள்கிறோம் — சைட் விசிட் திட்டமிட விரும்புகிறீர்களா? எந்த நாள் வசதி?",
    "quote.caption":
      "{project} — செலவு விவரம் {number}. அனைத்தும் சேர்த்து மொத்தம் Rs. {total}",
    "voice.hello": "வணக்கம்{name}, நான் {company} நிறுவனத்திலிருந்து {agent}.",
    "voice.confirm":
      "நீங்கள் சைட் விசிட்{projectParen} புக் செய்துள்ளீர்கள்: {day}, {time}. உறுதிப்படுத்த அழைக்கிறேன் — நீங்கள் வர முடியுமா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.",
    "voice.confirmTentative":
      "சைட் விசிட்டில்{projectParen} ஆர்வம் காட்டினீர்கள். எந்த நாள், எந்த நேரம் உங்களுக்கு வசதியாக இருக்கும்?",
    "voice.reminder":
      "நினைவூட்டுவதற்காக அழைத்தேன் — உங்கள் சைட் விசிட்{projectParen} இன்று {time} உறுதி செய்யப்பட்டுள்ளது. நீங்கள் வருகிறீர்களா?",
    "voice.enquiry":
      "நீங்கள் {project} பற்றி விசாரித்திருந்தீர்கள் — இப்போது ஒரு நிமிடம் பேசலாமா?",
    "voice.enquiryCold":
      "எங்களிடம் உள்ள சில சொத்துகள் பற்றி சொல்ல அழைக்கிறேன் — இப்போது ஒரு நிமிடம் பேசலாமா?",
  },

  Telugu: {
    "visit.intro": "నమస్కారం{name}! ",
    "visit.introMissedCall":
      "నమస్కారం{name}! మీ సైట్ విజిట్‌ను నిర్ధారించడానికి కాల్ చేశాం, కానీ మాట్లాడలేకపోయాం 🙏\n\n",
    "visit.askDay":
      "సైట్ విజిట్‌కు{projectParen} ఏ రోజు, ఏ సమయం మీకు అనుకూలం? ఇక్కడే రిప్లై చేయండి.",
    "visit.scheduled":
      "మీ సైట్ విజిట్{projectParen} షెడ్యూల్ అయింది: {day}, {time}.\n\nమీరు వస్తున్నారా? నిర్ధారించడానికి *అవును* అని, సమయం మార్చాలంటే *లేదు* అని రాయండి.",
    "visit.btnYes": "అవును, వస్తాను ✅",
    "visit.btnNo": "లేదు, తేదీ మార్చండి",
    "visit.ackYes":
      "ధన్యవాదాలు! మీ విజిట్ నిర్ధారించబడింది: {day}, {time}. అక్కడ కలుద్దాం 🙏",
    "visit.ackNo":
      "పర్వాలేదు 🙏 వేరే ఏ రోజు, ఏ సమయం మీకు అనుకూలం? ఇంకా ఖచ్చితంగా తెలియకపోతే, మేము మళ్లీ ఎప్పుడు సంప్రదించాలో చెప్పండి.",
    "visit.callMoved":
      "📅 కాల్‌లో మాట్లాడినట్లుగా మీ సైట్ విజిట్ ఇప్పుడు మార్చబడింది: {day}, {time}.{projectLine}\nనిర్ధారించడానికి *అవును* అని, మార్చడానికి *లేదు* అని రాయండి.",
    "visit.callConfirmed":
      "✅ మీ సైట్ విజిట్ నిర్ధారించబడింది: {day}, {time}.{projectLine}\nఅక్కడ కలుద్దాం! 🙏",
    "visit.callFollowUp":
      "సరే 🙏 {date} సమయంలో మిమ్మల్ని సంప్రదిస్తాం. ముందే విజిట్ చేయాలనుకుంటే ఇక్కడ మెసేజ్ చేయండి.",
    "visit.callDeclined":
      "కాల్‌లో సమయం ఇచ్చినందుకు ధన్యవాదాలు 🙏 విజిట్‌కు వేరే ఏ రోజు, ఏ సమయం అనుకూలం? లేదా మేము మళ్లీ ఎప్పుడు సంప్రదించాలో చెప్పండి.",
    "call.callback":
      "సరే 🙏 మీకు {when} కాల్ చేస్తాం. వేరే సమయం అనుకూలమైతే ఇక్కడ చెప్పండి.",
    "call.whenToday": "ఈ రోజు సుమారు {time}కి",
    "call.whenTomorrow": "రేపు సుమారు {time}కి",
    "call.whenDate": "{date}న సుమారు {time}కి",
    "call.dropped":
      "నమస్కారం{name}! మన కాల్ మధ్యలో కట్ అయింది 🙏 ఇక్కడే కొనసాగిద్దామా? సైట్ విజిట్‌కు ఏ రోజు అనుకూలం?",
    "call.interested":
      "నమస్కారం{name}! కాల్‌లో మాతో మాట్లాడినందుకు ధన్యవాదాలు 🙏 సైట్ విజిట్‌కు ఏ రోజు, ఏ సమయం అనుకూలం?",
    "call.notReached":
      "నమస్కారం{name}! మీ ప్రాపర్టీ వెతుకులాట గురించి కాల్ చేశాం 🙏 మీరు ఎలాంటి ప్రాపర్టీ కోసం చూస్తున్నారు? ఎప్పుడైనా ఇక్కడ రిప్లై చేయండి.",
    "ai.hold": "మీ మెసేజ్ అందింది 🙏 ఒక నిమిషంలో వివరాలతో జవాబిస్తాం.",
    "media.photosCaption": "{project} ఫోటోలు 🏠",
    "media.brochureCaption": "{project} బ్రోచర్ 📄",
    "media.altBrochure":
      "ప్రస్తుతం నా దగ్గర {project} బ్రోచర్ లేదు, కానీ {other} బ్రోచర్ ఉంది. అది పంపమంటారా?",
    "media.offerBoth": "ఫోటోలు లేదా బ్రోచర్ పంపమంటారా?",
    "media.offerImages": "ఫోటోలు పంపమంటారా?",
    "media.offerBrochure": "బ్రోచర్ పంపమంటారా?",
    "referral.number":
      "{person} గారి నంబర్: {phone}\nనేరుగా WhatsApp లేదా కాల్ చేయవచ్చు 🙂",
    "optout.ack":
      'సరే, ఇకపై మీకు మెసేజ్ చేయం. అవసరమైనప్పుడు ఇక్కడ "Hi" పంపండి 🙏',
    "followup.1":
      "నమస్కారం{name}! మీ ప్రాపర్టీ అవసరం గురించి ఫాలో-అప్ చేస్తున్నాం. ఇంకా వెతుకుతున్నారా? సహాయం చేయడానికి సిద్ధంగా ఉన్నాం.",
    "followup.2":
      "నమస్కారం{name}, మీ కోసం కొన్ని మంచి ఆప్షన్లు సిద్ధంగా ఉన్నాయి. సైట్ విజిట్ బుక్ చేయాలనుకుంటున్నారా?",
    "followup.3":
      "నమస్కారం{name}, చివరిసారిగా అడుగుతున్నాం. ఇప్పుడు సరైన సమయం కాకపోతే పర్వాలేదు — అవసరమైనప్పుడు ఇక్కడ మెసేజ్ చేయండి.",
    "followup.4":
      "నమస్కారం{name}, ఇంకా ప్రాపర్టీ వెతుకుతుంటే చెప్పండి — సహాయానికి మేము ఇక్కడ ఉన్నాం.",
    "reengage.1":
      'నమస్కారం{name}! గతసారి ఇది సరైన సమయం కాదని చెప్పారు — పర్వాలేదు 🙂 మా దగ్గర కొన్ని కొత్త ఆప్షన్లు, ఆఫర్లు ఉన్నాయి. చూడాలంటే "అవును" అని రిప్లై చేయండి.',
    "reengage.2":
      "నమస్కారం{name}, ఊరికే అడుగుతున్నాం — ఇప్పుడు ప్రాపర్టీ వెతుకుతున్నారా? ఎప్పుడైనా ఇక్కడ మెసేజ్ చేయండి. (మెసేజ్‌లు ఆపడానికి STOP అని పంపండి.)",
    "followup.analyzer":
      "నమస్కారం{name}, మీ ప్రాపర్టీ అవసరం గురించి మాట్లాడదామా?",
    "followup.afterCallDate":
      "నమస్కారం{name}! ఈ సమయానికి సంప్రదించమని మీరు చెప్పారు — సైట్ విజిట్ ప్లాన్ చేద్దామా? మీకు ఏ రోజు అనుకూలం?",
    "followup.afterCall":
      "నమస్కారం{name}! మన కాల్ తర్వాత ఫాలో-అప్ చేస్తున్నాం — సైట్ విజిట్ ప్లాన్ చేయాలనుకుంటున్నారా? ఏ రోజు అనుకూలం?",
    "quote.caption":
      "{project} — కాస్ట్ షీట్ {number}. అన్నీ కలిపి మొత్తం Rs. {total}",
    "voice.hello": "నమస్కారం{name}, నేను {company} నుండి {agent}.",
    "voice.confirm":
      "మీరు సైట్ విజిట్{projectParen} బుక్ చేశారు: {day}, {time}. నిర్ధారించడానికి కాల్ చేస్తున్నాను — మీరు రాగలరా? అవును లేదా లేదు అని చెప్పండి.",
    "voice.confirmTentative":
      "మీరు సైట్ విజిట్‌కు{projectParen} ఆసక్తి చూపారు. ఏ రోజు, ఏ సమయం మీకు అనుకూలం?",
    "voice.reminder":
      "గుర్తు చేయడానికి కాల్ చేశాను — మీ సైట్ విజిట్{projectParen} ఈ రోజు {time}కి నిర్ధారించబడింది. మీరు వస్తున్నారా?",
    "voice.enquiry":
      "మీరు {project} గురించి అడిగారు — ఇప్పుడు ఒక నిమిషం మాట్లాడవచ్చా?",
    "voice.enquiryCold":
      "మా దగ్గర ఉన్న కొన్ని ప్రాపర్టీల గురించి చెప్పడానికి కాల్ చేశాను — ఇప్పుడు ఒక నిమిషం మాట్లాడవచ్చా?",
  },

  Kannada: {
    "visit.intro": "ನಮಸ್ಕಾರ{name}! ",
    "visit.introMissedCall":
      "ನಮಸ್ಕಾರ{name}! ನಿಮ್ಮ ಸೈಟ್ ವಿಸಿಟ್ ಖಚಿತಪಡಿಸಲು ಕರೆ ಮಾಡಿದ್ದೆವು, ಆದರೆ ಮಾತನಾಡಲು ಆಗಲಿಲ್ಲ 🙏\n\n",
    "visit.askDay":
      "ಸೈಟ್ ವಿಸಿಟ್‌ಗೆ{projectParen} ಯಾವ ದಿನ, ಯಾವ ಸಮಯ ನಿಮಗೆ ಅನುಕೂಲ? ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.",
    "visit.scheduled":
      "ನಿಮ್ಮ ಸೈಟ್ ವಿಸಿಟ್{projectParen} ನಿಗದಿಯಾಗಿದೆ: {day}, {time}.\n\nನೀವು ಬರುತ್ತೀರಾ? ಖಚಿತಪಡಿಸಲು *ಹೌದು* ಎಂದು, ಸಮಯ ಬದಲಿಸಲು *ಇಲ್ಲ* ಎಂದು ಬರೆಯಿರಿ.",
    "visit.btnYes": "ಹೌದು, ಖಚಿತ ✅",
    "visit.btnNo": "ಇಲ್ಲ, ದಿನಾಂಕ ಬದಲಿಸಿ",
    "visit.ackYes":
      "ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ವಿಸಿಟ್ ಖಚಿತವಾಗಿದೆ: {day}, {time}. ಅಲ್ಲಿ ಭೇಟಿಯಾಗೋಣ 🙏",
    "visit.ackNo":
      "ಪರವಾಗಿಲ್ಲ 🙏 ಬೇರೆ ಯಾವ ದಿನ, ಯಾವ ಸಮಯ ನಿಮಗೆ ಅನುಕೂಲ? ಇನ್ನೂ ಖಚಿತವಿಲ್ಲದಿದ್ದರೆ, ನಾವು ಮತ್ತೆ ಯಾವಾಗ ಸಂಪರ್ಕಿಸಬೇಕು ಎಂದು ತಿಳಿಸಿ.",
    "visit.callMoved":
      "📅 ಕರೆಯಲ್ಲಿ ಮಾತನಾಡಿದಂತೆ ನಿಮ್ಮ ಸೈಟ್ ವಿಸಿಟ್ ಈಗ ಬದಲಾಗಿದೆ: {day}, {time}.{projectLine}\nಖಚಿತಪಡಿಸಲು *ಹೌದು* ಎಂದು, ಬದಲಿಸಲು *ಇಲ್ಲ* ಎಂದು ಬರೆಯಿರಿ.",
    "visit.callConfirmed":
      "✅ ನಿಮ್ಮ ಸೈಟ್ ವಿಸಿಟ್ ಖಚಿತವಾಗಿದೆ: {day}, {time}.{projectLine}\nಅಲ್ಲಿ ಭೇಟಿಯಾಗೋಣ! 🙏",
    "visit.callFollowUp":
      "ಸರಿ 🙏 {date} ಸುಮಾರಿಗೆ ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸುತ್ತೇವೆ. ಅದಕ್ಕೂ ಮೊದಲು ವಿಸಿಟ್ ಮಾಡಲು ಬಯಸಿದರೆ ಇಲ್ಲಿ ಮೆಸೇಜ್ ಮಾಡಿ.",
    "visit.callDeclined":
      "ಕರೆಯಲ್ಲಿ ಸಮಯ ನೀಡಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು 🙏 ವಿಸಿಟ್‌ಗೆ ಬೇರೆ ಯಾವ ದಿನ, ಸಮಯ ಅನುಕೂಲ? ಅಥವಾ ನಾವು ಮತ್ತೆ ಯಾವಾಗ ಸಂಪರ್ಕಿಸಬೇಕು ಎಂದು ತಿಳಿಸಿ.",
    "call.callback":
      "ಸರಿ 🙏 ನಿಮಗೆ {when} ಕರೆ ಮಾಡುತ್ತೇವೆ. ಬೇರೆ ಸಮಯ ಅನುಕೂಲವಾದರೆ ಇಲ್ಲಿ ತಿಳಿಸಿ.",
    "call.whenToday": "ಇಂದು ಸುಮಾರು {time}ಕ್ಕೆ",
    "call.whenTomorrow": "ನಾಳೆ ಸುಮಾರು {time}ಕ್ಕೆ",
    "call.whenDate": "{date} ರಂದು ಸುಮಾರು {time}ಕ್ಕೆ",
    "call.dropped":
      "ನಮಸ್ಕಾರ{name}! ನಮ್ಮ ಕರೆ ಮಧ್ಯದಲ್ಲಿ ಕಡಿತಗೊಂಡಿತು 🙏 ಇಲ್ಲೇ ಮುಂದುವರಿಸೋಣವೇ? ಸೈಟ್ ವಿಸಿಟ್‌ಗೆ ಯಾವ ದಿನ ಅನುಕೂಲ?",
    "call.interested":
      "ನಮಸ್ಕಾರ{name}! ಕರೆಯಲ್ಲಿ ನಮ್ಮೊಂದಿಗೆ ಮಾತನಾಡಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು 🙏 ಸೈಟ್ ವಿಸಿಟ್‌ಗೆ ಯಾವ ದಿನ, ಯಾವ ಸಮಯ ಅನುಕೂಲ?",
    "call.notReached":
      "ನಮಸ್ಕಾರ{name}! ನಿಮ್ಮ ಪ್ರಾಪರ್ಟಿ ಹುಡುಕಾಟದ ಬಗ್ಗೆ ಕರೆ ಮಾಡಿದ್ದೆವು 🙏 ನೀವು ಯಾವ ರೀತಿಯ ಪ್ರಾಪರ್ಟಿ ಹುಡುಕುತ್ತಿದ್ದೀರಿ? ಯಾವಾಗ ಬೇಕಾದರೂ ಇಲ್ಲಿ ಉತ್ತರಿಸಿ.",
    "ai.hold":
      "ನಿಮ್ಮ ಮೆಸೇಜ್ ತಲುಪಿದೆ 🙏 ಒಂದು ನಿಮಿಷದಲ್ಲಿ ವಿವರಗಳೊಂದಿಗೆ ಉತ್ತರಿಸುತ್ತೇವೆ.",
    "media.photosCaption": "{project} ಫೋಟೋಗಳು 🏠",
    "media.brochureCaption": "{project} ಬ್ರೋಷರ್ 📄",
    "media.altBrochure":
      "ಸದ್ಯ ನನ್ನ ಬಳಿ {project} ಬ್ರೋಷರ್ ಇಲ್ಲ, ಆದರೆ {other} ಬ್ರೋಷರ್ ಇದೆ. ಅದನ್ನು ಕಳುಹಿಸಲೇ?",
    "media.offerBoth": "ಫೋಟೋಗಳು ಅಥವಾ ಬ್ರೋಷರ್ ಕಳುಹಿಸಲೇ?",
    "media.offerImages": "ಫೋಟೋಗಳನ್ನು ಕಳುಹಿಸಲೇ?",
    "media.offerBrochure": "ಬ್ರೋಷರ್ ಕಳುಹಿಸಲೇ?",
    "referral.number":
      "{person} ಅವರ ನಂಬರ್: {phone}\nನೇರವಾಗಿ WhatsApp ಅಥವಾ ಕರೆ ಮಾಡಬಹುದು 🙂",
    "optout.ack":
      'ಸರಿ, ಇನ್ನು ಮುಂದೆ ನಿಮಗೆ ಮೆಸೇಜ್ ಮಾಡುವುದಿಲ್ಲ. ಬೇಕಾದಾಗ ಇಲ್ಲಿ "Hi" ಕಳುಹಿಸಿ 🙏',
    "followup.1":
      "ನಮಸ್ಕಾರ{name}! ನಿಮ್ಮ ಪ್ರಾಪರ್ಟಿ ಅಗತ್ಯದ ಬಗ್ಗೆ ಫಾಲೋ-ಅಪ್ ಮಾಡುತ್ತಿದ್ದೇವೆ. ಇನ್ನೂ ಹುಡುಕುತ್ತಿದ್ದೀರಾ? ಸಹಾಯ ಮಾಡಲು ಸಿದ್ಧರಿದ್ದೇವೆ.",
    "followup.2":
      "ನಮಸ್ಕಾರ{name}, ನಿಮಗಾಗಿ ಕೆಲವು ಉತ್ತಮ ಆಯ್ಕೆಗಳು ಸಿದ್ಧವಾಗಿವೆ. ಸೈಟ್ ವಿಸಿಟ್ ಬುಕ್ ಮಾಡಲು ಬಯಸುವಿರಾ?",
    "followup.3":
      "ನಮಸ್ಕಾರ{name}, ಕೊನೆಯ ಬಾರಿ ಕೇಳುತ್ತಿದ್ದೇವೆ. ಈಗ ಸರಿಯಾದ ಸಮಯವಲ್ಲದಿದ್ದರೆ ಪರವಾಗಿಲ್ಲ — ಬೇಕಾದಾಗ ಇಲ್ಲಿ ಮೆಸೇಜ್ ಮಾಡಿ.",
    "followup.4":
      "ನಮಸ್ಕಾರ{name}, ಇನ್ನೂ ಪ್ರಾಪರ್ಟಿ ಹುಡುಕುತ್ತಿದ್ದರೆ ತಿಳಿಸಿ — ಸಹಾಯಕ್ಕೆ ನಾವು ಇಲ್ಲಿದ್ದೇವೆ.",
    "reengage.1":
      'ನಮಸ್ಕಾರ{name}! ಹಿಂದಿನ ಬಾರಿ ಇದು ಸರಿಯಾದ ಸಮಯವಲ್ಲ ಎಂದಿದ್ದಿರಿ — ಪರವಾಗಿಲ್ಲ 🙂 ನಮ್ಮಲ್ಲಿ ಕೆಲವು ಹೊಸ ಆಯ್ಕೆಗಳು ಮತ್ತು ಆಫರ್‌ಗಳಿವೆ. ನೋಡಲು ಬಯಸಿದರೆ "ಹೌದು" ಎಂದು ಉತ್ತರಿಸಿ.',
    "reengage.2":
      "ನಮಸ್ಕಾರ{name}, ಸುಮ್ಮನೆ ವಿಚಾರಿಸುತ್ತಿದ್ದೇವೆ — ಈಗ ಪ್ರಾಪರ್ಟಿ ಹುಡುಕುತ್ತಿದ್ದೀರಾ? ಯಾವಾಗ ಬೇಕಾದರೂ ಇಲ್ಲಿ ಮೆಸೇಜ್ ಮಾಡಿ. (ಮೆಸೇಜ್ ನಿಲ್ಲಿಸಲು STOP ಎಂದು ಕಳುಹಿಸಿ.)",
    "followup.analyzer":
      "ನಮಸ್ಕಾರ{name}, ನಿಮ್ಮ ಪ್ರಾಪರ್ಟಿ ಅಗತ್ಯದ ಬಗ್ಗೆ ಮುಂದುವರಿಸೋಣವೇ?",
    "followup.afterCallDate":
      "ನಮಸ್ಕಾರ{name}! ಈ ಸಮಯದ ಸುಮಾರಿಗೆ ಸಂಪರ್ಕಿಸಲು ನೀವು ಹೇಳಿದ್ದಿರಿ — ಸೈಟ್ ವಿಸಿಟ್ ಪ್ಲಾನ್ ಮಾಡೋಣವೇ? ನಿಮಗೆ ಯಾವ ದಿನ ಅನುಕೂಲ?",
    "followup.afterCall":
      "ನಮಸ್ಕಾರ{name}! ನಮ್ಮ ಕರೆಯ ನಂತರ ಫಾಲೋ-ಅಪ್ ಮಾಡುತ್ತಿದ್ದೇವೆ — ಸೈಟ್ ವಿಸಿಟ್ ಪ್ಲಾನ್ ಮಾಡಲು ಬಯಸುವಿರಾ? ಯಾವ ದಿನ ಅನುಕೂಲ?",
    "quote.caption":
      "{project} — ಕಾಸ್ಟ್ ಶೀಟ್ {number}. ಎಲ್ಲಾ ಸೇರಿ ಒಟ್ಟು Rs. {total}",
    "voice.hello": "ನಮಸ್ಕಾರ{name}, ನಾನು {company} ಇಂದ {agent}.",
    "voice.confirm":
      "ನೀವು ಸೈಟ್ ವಿಸಿಟ್{projectParen} ಬುಕ್ ಮಾಡಿದ್ದೀರಿ: {day}, {time}. ಖಚಿತಪಡಿಸಲು ಕರೆ ಮಾಡುತ್ತಿದ್ದೇನೆ — ನೀವು ಬರಲು ಸಾಧ್ಯವೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.",
    "voice.confirmTentative":
      "ನೀವು ಸೈಟ್ ವಿಸಿಟ್‌ಗೆ{projectParen} ಆಸಕ್ತಿ ತೋರಿಸಿದ್ದೀರಿ. ಯಾವ ದಿನ, ಯಾವ ಸಮಯ ನಿಮಗೆ ಅನುಕೂಲ?",
    "voice.reminder":
      "ನೆನಪಿಸಲು ಕರೆ ಮಾಡಿದ್ದೇನೆ — ನಿಮ್ಮ ಸೈಟ್ ವಿಸಿಟ್{projectParen} ಇಂದು {time}ಕ್ಕೆ ಖಚಿತವಾಗಿದೆ. ನೀವು ಬರುತ್ತಿದ್ದೀರಾ?",
    "voice.enquiry":
      "ನೀವು {project} ಬಗ್ಗೆ ವಿಚಾರಿಸಿದ್ದಿರಿ — ಈಗ ಒಂದು ನಿಮಿಷ ಮಾತನಾಡಬಹುದೇ?",
    "voice.enquiryCold":
      "ನಮ್ಮಲ್ಲಿರುವ ಕೆಲವು ಪ್ರಾಪರ್ಟಿಗಳ ಬಗ್ಗೆ ತಿಳಿಸಲು ಕರೆ ಮಾಡಿದ್ದೇನೆ — ಈಗ ಒಂದು ನಿಮಿಷ ಮಾತನಾಡಬಹುದೇ?",
  },

  Malayalam: {
    "visit.intro": "നമസ്കാരം{name}! ",
    "visit.introMissedCall":
      "നമസ്കാരം{name}! നിങ്ങളുടെ സൈറ്റ് വിസിറ്റ് ഉറപ്പാക്കാൻ ഞങ്ങൾ വിളിച്ചിരുന്നു, പക്ഷേ സംസാരിക്കാൻ കഴിഞ്ഞില്ല 🙏\n\n",
    "visit.askDay":
      "സൈറ്റ് വിസിറ്റിന്{projectParen} ഏത് ദിവസം, ഏത് സമയം നിങ്ങൾക്ക് സൗകര്യമാണ്? ഇവിടെ തന്നെ മറുപടി അയക്കൂ.",
    "visit.scheduled":
      "നിങ്ങളുടെ സൈറ്റ് വിസിറ്റ്{projectParen} നിശ്ചയിച്ചിരിക്കുന്നു: {day}, {time}.\n\nനിങ്ങൾ വരുമോ? ഉറപ്പാക്കാൻ *അതെ* എന്നും, സമയം മാറ്റാൻ *ഇല്ല* എന്നും എഴുതൂ.",
    "visit.btnYes": "അതെ, ഉറപ്പ് ✅",
    "visit.btnNo": "ഇല്ല, തീയതി മാറ്റൂ",
    "visit.ackYes":
      "നന്ദി! നിങ്ങളുടെ വിസിറ്റ് ഉറപ്പായി: {day}, {time}. അവിടെ കാണാം 🙏",
    "visit.ackNo":
      "സാരമില്ല 🙏 മറ്റേത് ദിവസം, ഏത് സമയം നിങ്ങൾക്ക് സൗകര്യമാണ്? ഇനിയും ഉറപ്പില്ലെങ്കിൽ, ഞങ്ങൾ എപ്പോൾ ബന്ധപ്പെടണമെന്ന് പറയൂ.",
    "visit.callMoved":
      "📅 കോളിൽ സംസാരിച്ചതനുസരിച്ച് നിങ്ങളുടെ സൈറ്റ് വിസിറ്റ് ഇപ്പോൾ മാറ്റി: {day}, {time}.{projectLine}\nഉറപ്പാക്കാൻ *അതെ* എന്നും, മാറ്റാൻ *ഇല്ല* എന്നും എഴുതൂ.",
    "visit.callConfirmed":
      "✅ നിങ്ങളുടെ സൈറ്റ് വിസിറ്റ് ഉറപ്പായി: {day}, {time}.{projectLine}\nഅവിടെ കാണാം! 🙏",
    "visit.callFollowUp":
      "ശരി 🙏 {date} ഓടെ ഞങ്ങൾ നിങ്ങളെ ബന്ധപ്പെടും. അതിനുമുമ്പ് വിസിറ്റ് ചെയ്യണമെങ്കിൽ ഇവിടെ മെസേജ് ചെയ്യൂ.",
    "visit.callDeclined":
      "കോളിൽ സമയം തന്നതിന് നന്ദി 🙏 വിസിറ്റിന് മറ്റേത് ദിവസം, സമയം സൗകര്യമാണ്? അല്ലെങ്കിൽ ഞങ്ങൾ എപ്പോൾ ബന്ധപ്പെടണമെന്ന് പറയൂ.",
    "call.callback":
      "ശരി 🙏 ഞങ്ങൾ നിങ്ങളെ {when} വിളിക്കാം. മറ്റൊരു സമയം സൗകര്യമെങ്കിൽ ഇവിടെ പറയൂ.",
    "call.whenToday": "ഇന്ന് ഏകദേശം {time}ന്",
    "call.whenTomorrow": "നാളെ ഏകദേശം {time}ന്",
    "call.whenDate": "{date}ന് ഏകദേശം {time}ന്",
    "call.dropped":
      "നമസ്കാരം{name}! നമ്മുടെ കോൾ ഇടയ്ക്ക് മുറിഞ്ഞുപോയി 🙏 ഇവിടെ തുടരാമോ? സൈറ്റ് വിസിറ്റിന് ഏത് ദിവസം സൗകര്യമാണ്?",
    "call.interested":
      "നമസ്കാരം{name}! കോളിൽ ഞങ്ങളോട് സംസാരിച്ചതിന് നന്ദി 🙏 സൈറ്റ് വിസിറ്റിന് ഏത് ദിവസം, ഏത് സമയം സൗകര്യമാണ്?",
    "call.notReached":
      "നമസ്കാരം{name}! നിങ്ങളുടെ പ്രോപ്പർട്ടി തിരച്ചിലിനെക്കുറിച്ച് ഞങ്ങൾ വിളിച്ചിരുന്നു 🙏 ഏത് തരം പ്രോപ്പർട്ടിയാണ് നിങ്ങൾ നോക്കുന്നത്? എപ്പോൾ വേണമെങ്കിലും ഇവിടെ മറുപടി അയക്കൂ.",
    "ai.hold":
      "നിങ്ങളുടെ മെസേജ് കിട്ടി 🙏 ഒരു മിനിറ്റിനുള്ളിൽ വിവരങ്ങളോടെ മറുപടി നൽകാം.",
    "media.photosCaption": "{project} ഫോട്ടോകൾ 🏠",
    "media.brochureCaption": "{project} ബ്രോഷർ 📄",
    "media.altBrochure":
      "ഇപ്പോൾ എന്റെ കയ്യിൽ {project} ബ്രോഷർ ഇല്ല, പക്ഷേ {other} ബ്രോഷർ ഉണ്ട്. അത് അയക്കട്ടെ?",
    "media.offerBoth": "ഫോട്ടോകളോ ബ്രോഷറോ അയക്കട്ടെ?",
    "media.offerImages": "ഫോട്ടോകൾ അയക്കട്ടെ?",
    "media.offerBrochure": "ബ്രോഷർ അയക്കട്ടെ?",
    "referral.number":
      "{person} (നമ്പർ): {phone}\nനേരിട്ട് WhatsApp ചെയ്യാനോ വിളിക്കാനോ കഴിയും 🙂",
    "optout.ack":
      'ശരി, ഇനി ഞങ്ങൾ നിങ്ങൾക്ക് മെസേജ് അയക്കില്ല. ആവശ്യമുള്ളപ്പോൾ ഇവിടെ "Hi" അയക്കൂ 🙏',
    "followup.1":
      "നമസ്കാരം{name}! നിങ്ങളുടെ പ്രോപ്പർട്ടി ആവശ്യത്തെക്കുറിച്ച് ഫോളോ-അപ്പ് ചെയ്യുകയാണ്. ഇപ്പോഴും നോക്കുന്നുണ്ടോ? സഹായിക്കാൻ ഞങ്ങൾ തയ്യാറാണ്.",
    "followup.2":
      "നമസ്കാരം{name}, നിങ്ങൾക്കായി ചില നല്ല ഓപ്ഷനുകൾ തയ്യാറാണ്. സൈറ്റ് വിസിറ്റ് ബുക്ക് ചെയ്യണോ?",
    "followup.3":
      "നമസ്കാരം{name}, അവസാനമായി ഒന്നുകൂടി ചോദിക്കുകയാണ്. ഇപ്പോൾ ശരിയായ സമയമല്ലെങ്കിൽ സാരമില്ല — ആവശ്യമുള്ളപ്പോൾ ഇവിടെ മെസേജ് ചെയ്യൂ.",
    "followup.4":
      "നമസ്കാരം{name}, ഇപ്പോഴും പ്രോപ്പർട്ടി നോക്കുന്നുണ്ടെങ്കിൽ അറിയിക്കൂ — സഹായിക്കാൻ ഞങ്ങൾ ഇവിടെയുണ്ട്.",
    "reengage.1":
      'നമസ്കാരം{name}! കഴിഞ്ഞ തവണ ഇപ്പോൾ ശരിയായ സമയമല്ലെന്ന് പറഞ്ഞിരുന്നു — സാരമില്ല 🙂 ഞങ്ങളുടെ പക്കൽ ചില പുതിയ ഓപ്ഷനുകളും ഓഫറുകളും ഉണ്ട്. കാണണമെങ്കിൽ "അതെ" എന്ന് മറുപടി അയക്കൂ.',
    "reengage.2":
      "നമസ്കാരം{name}, വെറുതെ അന്വേഷിക്കുകയാണ് — ഇപ്പോൾ പ്രോപ്പർട്ടി നോക്കുന്നുണ്ടോ? എപ്പോൾ വേണമെങ്കിലും ഇവിടെ മെസേജ് ചെയ്യൂ. (മെസേജുകൾ നിർത്താൻ STOP എന്ന് അയക്കൂ.)",
    "followup.analyzer":
      "നമസ്കാരം{name}, നിങ്ങളുടെ പ്രോപ്പർട്ടി ആവശ്യത്തെക്കുറിച്ച് തുടർന്ന് സംസാരിക്കാമോ?",
    "followup.afterCallDate":
      "നമസ്കാരം{name}! ഈ സമയത്ത് ബന്ധപ്പെടാൻ നിങ്ങൾ പറഞ്ഞിരുന്നു — സൈറ്റ് വിസിറ്റ് പ്ലാൻ ചെയ്യട്ടെ? ഏത് ദിവസമാണ് നിങ്ങൾക്ക് സൗകര്യം?",
    "followup.afterCall":
      "നമസ്കാരം{name}! നമ്മുടെ കോളിന് ശേഷം ഫോളോ-അപ്പ് ചെയ്യുകയാണ് — സൈറ്റ് വിസിറ്റ് പ്ലാൻ ചെയ്യണോ? ഏത് ദിവസം സൗകര്യമാണ്?",
    "quote.caption":
      "{project} — കോസ്റ്റ് ഷീറ്റ് {number}. എല്ലാം ഉൾപ്പെടെ ആകെ Rs. {total}",
    "voice.hello": "നമസ്കാരം{name}, ഞാൻ {company}-ൽ നിന്ന് {agent} ആണ്.",
    "voice.confirm":
      "നിങ്ങൾ സൈറ്റ് വിസിറ്റ്{projectParen} ബുക്ക് ചെയ്തിട്ടുണ്ട്: {day}, {time}. ഉറപ്പാക്കാനാണ് വിളിക്കുന്നത് — നിങ്ങൾക്ക് വരാൻ കഴിയുമോ? അതെ അല്ലെങ്കിൽ ഇല്ല എന്ന് പറയൂ.",
    "voice.confirmTentative":
      "നിങ്ങൾ സൈറ്റ് വിസിറ്റിന്{projectParen} താൽപ്പര്യം കാണിച്ചിരുന്നു. ഏത് ദിവസം, ഏത് സമയം നിങ്ങൾക്ക് സൗകര്യമാണ്?",
    "voice.reminder":
      "ഓർമ്മിപ്പിക്കാനാണ് വിളിച്ചത് — നിങ്ങളുടെ സൈറ്റ് വിസിറ്റ്{projectParen} ഇന്ന് {time}ന് ഉറപ്പാണ്. നിങ്ങൾ വരുന്നുണ്ടോ?",
    "voice.enquiry":
      "നിങ്ങൾ {project} എന്ന പ്രോജക്റ്റിനെക്കുറിച്ച് അന്വേഷിച്ചിരുന്നു — ഇപ്പോൾ ഒരു മിനിറ്റ് സംസാരിക്കാമോ?",
    "voice.enquiryCold":
      "ഞങ്ങളുടെ ചില പ്രോപ്പർട്ടികളെക്കുറിച്ച് പറയാനാണ് വിളിക്കുന്നത് — ഇപ്പോൾ ഒരു മിനിറ്റ് സംസാരിക്കാമോ?",
  },

  Russian: {
    "visit.intro": "Здравствуйте{name}! ",
    "visit.introMissedCall":
      "Здравствуйте{name}! Мы звонили вам, чтобы подтвердить просмотр объекта, но не смогли дозвониться 🙏\n\n",
    "visit.askDay":
      "В какой день и время вам удобно приехать на просмотр{projectParen}? Просто ответьте здесь.",
    "visit.scheduled":
      "Ваш просмотр{projectParen} назначен на {day} в {time}.\n\nВы приедете? Подтвердите, пожалуйста, ответом *ДА* или напишите *НЕТ*, чтобы изменить дату.",
    "visit.btnYes": "Да, приеду ✅",
    "visit.btnNo": "Нет, изменить дату",
    "visit.ackYes":
      "Спасибо! Ваш просмотр подтверждён на {day} в {time}. До встречи 🙏",
    "visit.ackNo":
      "Без проблем 🙏 Какой другой день и время вам подойдут? Если пока не уверены, просто напишите, когда нам с вами связаться.",
    "visit.callMoved":
      "📅 Как мы договорились по телефону, ваш просмотр перенесён на {day} в {time}.{projectLine}\nОтветьте *ДА* для подтверждения или *НЕТ*, чтобы изменить.",
    "visit.callConfirmed":
      "✅ Ваш просмотр подтверждён на {day} в {time}.{projectLine}\nДо встречи! 🙏",
    "visit.callFollowUp":
      "Хорошо 🙏 Мы свяжемся с вами примерно {date}. Если захотите приехать раньше, пишите нам здесь в любое время.",
    "visit.callDeclined":
      "Спасибо, что уделили время для разговора 🙏 Какой другой день и время вам подойдут для просмотра? Или скажите, когда нам с вами связаться.",
    "call.callback":
      "Хорошо 🙏 Мы позвоним вам {when}. Если вам удобнее другое время, просто ответьте здесь.",
    "call.whenToday": "сегодня около {time}",
    "call.whenTomorrow": "завтра около {time}",
    "call.whenDate": "{date} около {time}",
    "call.dropped":
      "Здравствуйте{name}! Наш звонок прервался 🙏 Продолжим здесь? В какой день вам удобно приехать на просмотр?",
    "call.interested":
      "Здравствуйте{name}! Спасибо за разговор 🙏 В какой день и время вам удобно приехать на просмотр?",
    "call.notReached":
      "Здравствуйте{name}! Мы пытались дозвониться вам по поводу поиска недвижимости 🙏 Какой объект вы ищете? Можете ответить здесь в любое время.",
    "ai.hold":
      "Получили ваше сообщение 🙏 Отвечу с подробностями через минуту.",
    "media.photosCaption": "Фото {project} 🏠",
    "media.brochureCaption": "Брошюра {project} 📄",
    "media.altBrochure":
      "Сейчас у меня нет брошюры по {project}, но есть брошюра по {other}. Отправить её?",
    "media.offerBoth": "Отправить фото или брошюру?",
    "media.offerImages": "Отправить фото?",
    "media.offerBrochure": "Отправить брошюру?",
    "referral.number":
      "Номер {person}: {phone}\nМожно написать в WhatsApp или позвонить напрямую 🙂",
    "optout.ack":
      "Хорошо, мы больше не будем вам писать. Напишите «Привет» в любое время, если понадобится наша помощь 🙏",
    "followup.1":
      "Здравствуйте{name}! Напоминаем о вашем запросе по недвижимости. Вы всё ещё ищете? Будем рады помочь.",
    "followup.2":
      "Здравствуйте{name}, у нас для вас есть хорошие варианты. Хотите записаться на просмотр?",
    "followup.3":
      "Здравствуйте{name}, напоминаем в последний раз. Ничего страшного, если сейчас не время — пишите нам здесь, когда понадобится.",
    "followup.4":
      "Здравствуйте{name}, дайте знать, если вы всё ещё ищете недвижимость — мы готовы помочь.",
    "reengage.1":
      "Здравствуйте{name}! В прошлый раз вы сказали, что сейчас не время — это нормально 🙂 У нас появились новые варианты и предложения. Ответьте «Да», если хотите их посмотреть.",
    "reengage.2":
      "Здравствуйте{name}, просто интересуемся — вы сейчас ищете недвижимость? Пишите нам здесь в любое время. (Чтобы отписаться, ответьте STOP.)",
    "followup.analyzer":
      "Здравствуйте{name}, продолжим подбор недвижимости по вашему запросу?",
    "followup.afterCallDate":
      "Здравствуйте{name}! Вы просили связаться с вами примерно в это время — запланируем просмотр? Какой день вам подходит?",
    "followup.afterCall":
      "Здравствуйте{name}! Пишем после нашего звонка — хотите запланировать просмотр? Какой день вам удобен?",
    "quote.caption":
      "{project} — смета {number}. Итого, всё включено: Rs. {total}",
    "voice.hello": "Здравствуйте{name}, это {agent} из {company}.",
    "voice.confirm":
      "Вы записались на просмотр{projectParen} на {day} в {time}. Звоню, чтобы подтвердить — сможете приехать? Скажите, пожалуйста, да или нет.",
    "voice.confirmTentative":
      "Вы интересовались просмотром{projectParen}. В какой день и время вам было бы удобно?",
    "voice.reminder":
      "Напоминаю: ваш просмотр{projectParen} сегодня в {time}, он подтверждён. Вы приедете?",
    "voice.enquiry":
      "Вы интересовались объектом {project} — вам удобно сейчас поговорить минутку?",
    "voice.enquiryCold":
      "Звоню рассказать о некоторых наших объектах — вам удобно сейчас поговорить минутку?",
  },
};

module.exports = { MESSAGES, LANGUAGE_QUESTION };
