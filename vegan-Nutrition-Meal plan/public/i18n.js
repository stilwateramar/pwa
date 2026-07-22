/* Lightweight i18n: English + Hindi. Static text is tagged with data-i18n
   (textContent) or data-i18n-ph (placeholder). Dynamic text uses t(key). */
window.I18N = {
  en: {
    'nav.back': '← Back',
    'tab.ask': 'Ask a question', 'tab.plan': 'Meal Plan', 'tab.recipes': 'Recipes', 'tab.journal': 'Journal', 'tab.book': 'Appointment',
    'home.title': 'Welcome to Stilwater Health Portal',
    'home.ask.title': 'Ask a question', 'home.ask.desc': 'Stay on track with quick answers to your diet and nutrition questions.', 'home.ask.cta': 'Start chatting →',
    'home.plan.title': 'Meal Plan', 'home.plan.desc': 'Follow Stilwater’s weekly plan, or generate a fresh daily one from her regimen.', 'home.plan.cta': 'View today’s meals →',
    'home.recipes.title': 'Recipes', 'home.recipes.desc': 'Search cook-along recipes that fit Stilwater’s diet regimen, with step-by-step guides.', 'home.recipes.cta': 'Find a recipe →',
    'home.journal.title': 'Journal', 'home.journal.desc': 'Log what you eat, how you moved, slept and feel — a simple daily record on Stilwater’s plan.', 'home.journal.cta': 'Start journaling →',
    'home.book.title': 'Book Appointment', 'home.book.desc': 'Pick a day and time to talk one-on-one with Stilwater about your plan, progress or questions.', 'home.book.cta': 'See available times →',
    'chat.title': 'Ask a question', 'chat.sub': 'Ask questions about the diet and nutrition plan Stilwater has set for you. For meals, open the Meal Plan tab.',
    'chat.greeting': 'Hi! What would you like to know?', 'chat.placeholder': 'e.g. What’s my meal plan for today?', 'chat.send': 'Send', 'chat.typing': 'Typing…',
    'starter.1': 'What’s my meal plan for today?', 'starter.2': 'What’s for dinner tonight?', 'starter.3': 'How do I curb evening cravings?',
    'plan.badge': 'Following Stilwater’s weekly plan', 'plan.title': 'Today’s meals', 'plan.viewing': 'Viewing', 'plan.genHint': 'Prefer something else today?',
    'plan.generate': 'Generate a different plan', 'plan.generating': 'Generating…', 'plan.watch': 'Watch recipe', 'plan.search': 'Search recipe',
    'slot.Morning ritual': 'Morning ritual', 'slot.On waking': 'On waking', 'slot.Breakfast': 'Breakfast', 'slot.Snack': 'Snack', 'slot.Lunch': 'Lunch', 'slot.Dinner': 'Dinner', 'slot.Before Bed': 'Before Bed',
    'recipes.badge': 'Recipes', 'recipes.title': 'Find a recipe', 'recipes.sub': 'Search any dish, or upload a photo of the ingredients you have and we’ll suggest recipes. You can also tap a meal in your plan.',
    'recipes.placeholder': 'Search any dish — e.g. moong dal chilla', 'recipes.find': 'Find', 'recipes.or': 'OR',
    'recipes.upload.title': 'Upload a photo of your ingredients', 'recipes.upload.sub': 'We’ll suggest recipes you can make with what you have.',
    'recipes.ingText.ph': 'Or type the ingredients you have — e.g. tomato, onion, paneer', 'recipes.ingText.btn': 'Suggest recipes', 'recipes.videosIn': 'Recipe videos in', 'lang.label': 'Language',
    'recipes.empty': 'Search a dish, upload your ingredients, or open a meal from your plan.', 'recipes.youcanmake': 'Recipes you can make', 'recipes.spotted': 'Spotted:', 'recipes.looking': 'Looking at your ingredients…',
    'modal.video': 'Cooking videos', 'modal.shorts': 'Shorts', 'modal.howto': 'How to make it', 'modal.ingredients': 'Ingredients', 'modal.method': 'Method', 'modal.tips': 'Tips',
    'modal.download': '📄 Download as text', 'modal.finding': 'Finding cooking videos…', 'modal.writing': 'Writing the recipe…', 'modal.serves': 'Serves', 'modal.recipeTitle': 'Recipe', 'chatrecipe.title': 'Recipe videos',
    'recipe.veganTitle': 'Vegetarian recipes only', 'recipe.veganOnly': 'Stilwater is a vegetarian kitchen — we don’t share meat, fish or egg recipes. Try a vegetarian dish like paneer paratha, chana masala or vegetable biryani.',
    'journal.badge': 'Daily journal', 'journal.title': 'Journal your day', 'journal.sub': 'Log what you ate, how you moved, how you slept, how you feel, and what you’re grateful for — a simple running record for you and Stilwater.',
    'journal.empty': 'No entries yet. Log your first one below — Stilwater loves seeing your progress.', 'journal.addphoto': 'Add photo', 'journal.photoadded': 'Photo added', 'journal.record': 'Hold to speak', 'journal.save': 'Save entry',
    'cat.food': 'Food', 'cat.exercise': 'Exercise', 'cat.sleep': 'Sleep', 'cat.mood': 'Mood', 'cat.gratitude': 'Gratitude', 'cat.sugar': 'Blood sugar', 'cat.bp': 'Blood pressure',
    'prompt.food': 'What did you eat? e.g. brown rice and dal for lunch', 'prompt.exercise': 'How did you move today?', 'prompt.sleep': 'How did you sleep?', 'prompt.mood': 'How are you feeling right now?', 'prompt.gratitude': 'What are you grateful for today?', 'prompt.sugar': 'Log your blood sugar reading.', 'prompt.bp': 'Log your blood pressure reading.',
    'book.badge': 'Consultation', 'book.title': 'Book your appointment', 'book.sub': 'Choose a day and time to talk one-on-one with Stilwater about your plan, progress or questions.',
    'book.name': 'Your name (optional)', 'book.confirm': 'Confirm appointment', 'book.hint': 'Prototype — this shows Stilwater’s availability; no booking is sent yet.',
    'book.availTimes': 'Available times', 'book.noTimes': 'No times this day.', 'book.requested': 'Appointment requested', 'book.another': 'Book another time',
    'toast.saved': 'Saved to your journal', 'toast.booked': 'Appointment requested', 'toast.picked': 'Picked your meals for the day',
  },
  hi: {
    'nav.back': '← वापस',
    'tab.ask': 'सवाल पूछें', 'tab.plan': 'भोजन योजना', 'tab.recipes': 'रेसिपी', 'tab.journal': 'जर्नल', 'tab.book': 'अपॉइंटमेंट',
    'home.title': 'Stilwater के हेल्थ पोर्टल में आपका स्वागत है',
    'home.ask.title': 'सवाल पूछें', 'home.ask.desc': 'अपने आहार और पोषण से जुड़े सवालों के त्वरित जवाब पाएं।', 'home.ask.cta': 'चैट शुरू करें →',
    'home.plan.title': 'भोजन योजना', 'home.plan.desc': 'Stilwater की साप्ताहिक योजना अपनाएं, या रोज़ाना नई योजना बनाएं।', 'home.plan.cta': 'आज के भोजन देखें →',
    'home.recipes.title': 'रेसिपी', 'home.recipes.desc': 'Stilwater के आहार के अनुसार रेसिपी खोजें, स्टेप-बाय-स्टेप गाइड के साथ।', 'home.recipes.cta': 'रेसिपी खोजें →',
    'home.journal.title': 'जर्नल', 'home.journal.desc': 'आपने क्या खाया, कैसे चले, सोए और कैसा महसूस किया — एक सरल दैनिक रिकॉर्ड।', 'home.journal.cta': 'जर्नल शुरू करें →',
    'home.book.title': 'अपॉइंटमेंट बुक करें', 'home.book.desc': 'अपनी योजना, प्रगति या सवालों पर Stilwater से बात करने के लिए दिन और समय चुनें।', 'home.book.cta': 'उपलब्ध समय देखें →',
    'chat.title': 'सवाल पूछें', 'chat.sub': 'Stilwater द्वारा तय आहार और पोषण योजना के बारे में सवाल पूछें। भोजन के लिए भोजन योजना टैब खोलें।',
    'chat.greeting': 'नमस्ते! आप क्या जानना चाहेंगे?', 'chat.placeholder': 'जैसे — आज मेरी भोजन योजना क्या है?', 'chat.send': 'भेजें', 'chat.typing': 'टाइप हो रहा है…',
    'starter.1': 'आज मेरी भोजन योजना क्या है?', 'starter.2': 'आज रात के खाने में क्या है?', 'starter.3': 'शाम की क्रेविंग कैसे कम करूं?',
    'plan.badge': 'Stilwater की साप्ताहिक योजना का पालन', 'plan.title': 'आज के भोजन', 'plan.viewing': 'देख रहे हैं', 'plan.genHint': 'आज कुछ और पसंद है?',
    'plan.generate': 'अलग योजना बनाएं', 'plan.generating': 'बना रहे हैं…', 'plan.watch': 'रेसिपी देखें', 'plan.search': 'रेसिपी खोजें',
    'slot.Morning ritual': 'सुबह की दिनचर्या', 'slot.On waking': 'जागने पर', 'slot.Breakfast': 'नाश्ता', 'slot.Snack': 'स्नैक', 'slot.Lunch': 'दोपहर का भोजन', 'slot.Dinner': 'रात का भोजन', 'slot.Before Bed': 'सोने से पहले',
    'recipes.badge': 'रेसिपी', 'recipes.title': 'रेसिपी खोजें', 'recipes.sub': 'कोई भी व्यंजन खोजें, या अपनी सामग्री की फ़ोटो अपलोड करें और हम रेसिपी सुझाएंगे।',
    'recipes.placeholder': 'कोई भी व्यंजन खोजें — जैसे मूंग दाल चीला', 'recipes.find': 'खोजें', 'recipes.or': 'या',
    'recipes.upload.title': 'अपनी सामग्री की फ़ोटो अपलोड करें', 'recipes.upload.sub': 'आपके पास जो है उससे बनने वाली रेसिपी हम सुझाएंगे।',
    'recipes.ingText.ph': 'या अपनी सामग्री टाइप करें — जैसे टमाटर, प्याज, पनीर', 'recipes.ingText.btn': 'रेसिपी सुझाएं', 'recipes.videosIn': 'रेसिपी वीडियो इस भाषा में', 'lang.label': 'भाषा',
    'recipes.empty': 'कोई व्यंजन खोजें, सामग्री अपलोड करें, या अपनी योजना से कोई भोजन खोलें।', 'recipes.youcanmake': 'जो रेसिपी आप बना सकते हैं', 'recipes.spotted': 'मिला:', 'recipes.looking': 'आपकी सामग्री देख रहे हैं…',
    'modal.video': 'कुकिंग वीडियो', 'modal.shorts': 'शॉर्ट्स', 'modal.howto': 'कैसे बनाएं', 'modal.ingredients': 'सामग्री', 'modal.method': 'विधि', 'modal.tips': 'सुझाव',
    'modal.download': '📄 टेक्स्ट डाउनलोड करें', 'modal.finding': 'सबसे अच्छा वीडियो ढूंढ रहे हैं…', 'modal.writing': 'रेसिपी लिख रहे हैं…', 'modal.serves': 'लोगों के लिए', 'modal.recipeTitle': 'रेसिपी', 'chatrecipe.title': 'रेसिपी वीडियो',
    'recipe.veganTitle': 'केवल शाकाहारी रेसिपी', 'recipe.veganOnly': 'Stilwater एक शाकाहारी किचन है — हम मांस, मछली या अंडे की रेसिपी नहीं देते। कोई शाकाहारी व्यंजन आज़माएँ, जैसे पनीर पराठा, चना मसाला या वेज बिरयानी।',
    'journal.badge': 'दैनिक जर्नल', 'journal.title': 'अपना दिन लिखें', 'journal.sub': 'आपने क्या खाया, कैसे चले, कैसे सोए, कैसा महसूस किया, और किसके लिए आभारी हैं — एक सरल रिकॉर्ड।',
    'journal.empty': 'अभी कोई प्रविष्टि नहीं। नीचे अपनी पहली प्रविष्टि जोड़ें।', 'journal.addphoto': 'फ़ोटो जोड़ें', 'journal.photoadded': 'फ़ोटो जोड़ी गई', 'journal.record': 'बोलने के लिए दबाए रखें', 'journal.save': 'सहेजें',
    'cat.food': 'भोजन', 'cat.exercise': 'व्यायाम', 'cat.sleep': 'नींद', 'cat.mood': 'मनोदशा', 'cat.gratitude': 'आभार', 'cat.sugar': 'ब्लड शुगर', 'cat.bp': 'रक्तचाप',
    'prompt.food': 'आपने क्या खाया? जैसे दोपहर में ब्राउन राइस और दाल', 'prompt.exercise': 'आज आप कैसे चले-फिरे?', 'prompt.sleep': 'आप कैसे सोए?', 'prompt.mood': 'अभी आप कैसा महसूस कर रहे हैं?', 'prompt.gratitude': 'आज आप किसके लिए आभारी हैं?', 'prompt.sugar': 'अपना ब्लड शुगर दर्ज करें।', 'prompt.bp': 'अपना रक्तचाप दर्ज करें।',
    'book.badge': 'परामर्श', 'book.title': 'अपना अपॉइंटमेंट बुक करें', 'book.sub': 'अपनी योजना, प्रगति या सवालों पर Stilwater से बात करने के लिए दिन और समय चुनें।',
    'book.name': 'आपका नाम (वैकल्पिक)', 'book.confirm': 'अपॉइंटमेंट पक्का करें', 'book.hint': 'प्रोटोटाइप — यह Stilwater की उपलब्धता दिखाता है; अभी कोई बुकिंग नहीं भेजी जाती।',
    'book.availTimes': 'उपलब्ध समय', 'book.noTimes': 'इस दिन कोई समय नहीं।', 'book.requested': 'अपॉइंटमेंट का अनुरोध हो गया', 'book.another': 'दूसरा समय बुक करें',
    'toast.saved': 'जर्नल में सहेजा गया', 'toast.booked': 'अपॉइंटमेंट का अनुरोध हो गया', 'toast.picked': 'आज के भोजन चुन लिए',
  },
};

// UI + AI text are ALWAYS English. The language selector only picks the recipe
// VIDEO language (window.VLANG), used solely for YouTube search.
window.LANG = 'en';
window.VLANG = localStorage.getItem('vlang') || 'en';
window.t = function (key) {
  const d = window.I18N[window.LANG] || window.I18N.en;
  return (d && d[key] != null) ? d[key] : (window.I18N.en[key] != null ? window.I18N.en[key] : key);
};
window.applyStaticI18n = function () {
  document.documentElement.lang = window.LANG;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = window.t(el.getAttribute('data-i18n')); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.setAttribute('placeholder', window.t(el.getAttribute('data-i18n-ph'))); });
};
