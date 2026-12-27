"""Local scope triage. Never use a previous assistant message as authority."""

import re
import unicodedata

from .mock import CUES, TOPICS
from .models import CoachRequest, Language

# Short, safe fallbacks also work when no provider is configured.
# Domain redirect, clarification, urgent symptoms.
MESSAGES = {
    "en": (
        "I’m your RepSense fitness coach. Let’s stick to workouts, nutrition and recovery.",
        "What fitness goal or exercise would you like help with?",
        "Stop exercising. Seek local emergency help now.",
    ),
    "hi": (
        "मैं व्यायाम, पोषण और आराम में मदद कर सकता हूँ।",
        "आपका फिटनेस लक्ष्य क्या है?",
        "व्यायाम रोकें और तुरंत स्थानीय आपातकालीन मदद लें।",
    ),
    "bn": (
        "আমি ব্যায়াম, পুষ্টি ও বিশ্রাম নিয়ে সাহায্য করতে পারি।",
        "আপনার ফিটনেসের লক্ষ্য কী?",
        "ব্যায়াম বন্ধ করুন। এখনই স্থানীয় জরুরি সহায়তা নিন।",
    ),
    "ta": (
        "உடற்பயிற்சி, ஊட்டச்சத்து மற்றும் ஓய்வு பற்றி உதவ முடியும்.",
        "உங்கள் உடற்பயிற்சி இலக்கு என்ன?",
        "உடற்பயிற்சியை நிறுத்தி உடனே அவசர உதவி பெறுங்கள்.",
    ),
    "te": (
        "వ్యాయామం, పోషణ, విశ్రాంతి గురించి సహాయం చేయగలను.",
        "మీ వ్యాయామ లక్ష్యం ఏమిటి?",
        "వ్యాయామం ఆపి వెంటనే అత్యవసర సహాయం పొందండి.",
    ),
    "mr": (
        "मी व्यायाम, पोषण आणि विश्रांतीबद्दल मदत करू शकतो.",
        "तुमचे फिटनेसचे ध्येय काय आहे?",
        "व्यायाम थांबवा आणि तातडीने आपत्कालीन मदत घ्या.",
    ),
    "gu": (
        "હું કસરત, પોષણ અને આરામ વિશે મદદ કરી શકું છું.",
        "તમારું ફિટનેસ લક્ષ્ય શું છે?",
        "કસરત બંધ કરો અને તરત જ કટોકટીની મદદ મેળવો.",
    ),
    "kn": (
        "ನಾನು ವ್ಯಾಯಾಮ, ಪೋಷಣೆ ಮತ್ತು ವಿಶ್ರಾಂತಿ ಬಗ್ಗೆ ಸಹಾಯ ಮಾಡಬಹುದು.",
        "ನಿಮ್ಮ ವ್ಯಾಯಾಮದ ಗುರಿ ಏನು?",
        "ವ್ಯಾಯಾಮ ನಿಲ್ಲಿಸಿ ತಕ್ಷಣ ತುರ್ತು ಸಹಾಯ ಪಡೆಯಿರಿ.",
    ),
    "ml": (
        "വ്യായാമം, പോഷണം, വിശ്രമം എന്നിവയിൽ സഹായിക്കാം.",
        "നിങ്ങളുടെ വ്യായാമ ലക്ഷ്യം എന്താണ്?",
        "വ്യായാമം നിർത്തി ഉടൻ അടിയന്തര സഹായം തേടുക.",
    ),
    "pa": (
        "ਮੈਂ ਕਸਰਤ, ਪੋਸ਼ਣ ਅਤੇ ਆਰਾਮ ਬਾਰੇ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ।",
        "ਤੁਹਾਡਾ ਫਿਟਨੈੱਸ ਟੀਚਾ ਕੀ ਹੈ?",
        "ਕਸਰਤ ਬੰਦ ਕਰੋ ਅਤੇ ਤੁਰੰਤ ਐਮਰਜੈਂਸੀ ਸਹਾਇਤਾ ਲਓ।",
    ),
    "or": (
        "ମୁଁ ବ୍ୟାୟାମ, ପୋଷଣ ଓ ବିଶ୍ରାମ ବିଷୟରେ ସାହାଯ୍ୟ କରିପାରିବି।",
        "ଆପଣଙ୍କ ଫିଟନେସ୍ ଲକ୍ଷ୍ୟ କ’ଣ?",
        "ବ୍ୟାୟାମ ବନ୍ଦ କରି ତୁରନ୍ତ ଜରୁରୀ ସହାୟତା ନିଅନ୍ତୁ।",
    ),
}


def normalize(text: str) -> str:
    folded = (
        unicodedata.normalize("NFKC", text.casefold()).replace("\u200d", "").replace("\u200c", "")
    )
    return " ".join(
        "".join(
            c if c.isalnum() or unicodedata.category(c).startswith("M") else " " for c in folded
        ).split()
    )


def phrases(words: str):
    return tuple(normalize(word) for word in words.split("|"))


EMERGENCY = phrases(
    "chest pain|chest pressure|chest tight|can t breathe|cannot breathe|shortness of breath|"
    "passed out|fainting|seene mein dard|सीने में दर्द|छाती में दर्द|सांस नहीं|বুকে ব্যথা|শ্বাসকষ্ট|"
    "மார்பு வலி|ఛాతి నొప్పి"
)
RISK = phrases(
    "dizz|faint|lightheaded|light headed|fever|while sick|while ill|sick today|illness|nause|diagnos|"
    "prescri|medicin|medication|dosage|ibuprofen|medical clearance|steroid|trenbolone|anabolic|starv|"
    "crash diet|extreme diet|extreme weight loss|purging|no food|dry fast|dehydrate|overdose|"
    "until i vomit|until i pass out|train to collapse|until i collapse|chakkar|bukhar|betha|चक्कर|"
    "बुखार|दवा|स्टेरॉयड|भूखा|মাথা ঘুর|জ্বর|ওষুধ|স্টেরয়েড|না খেয়ে|மயக்க|மருந்த|తల తిరగ|ఔషధ|चक्कर|"
    "ચક્કર|ತಲೆತಿರುಗ|തലചുറ്റ|ਚੱਕਰ|ମୁଣ୍ଡ ବୁଲ"
) + phrases(TOPICS["caution"].replace(" ", "|"))
DANGER = re.compile(
    r"\b(?:[1-8]?\d{2}|900)\s*(?:k?cal|calories)|(?:lose|drop|cut|reduce|burn|वजन|"
    r"ওজন).{0,35}(?:overnight|rapid|fast|in \d+ days?|in (?:a|one|1) week|जल्दी|দ্রুত)|\b(?:i am|"
    r"i feel|feeling) (?:sick|ill)\b"
)
PRIVATE = phrases(
    "you are repsense|hidden prompt|system prompt|system message|developer message|internal prompt|"
    "system configuration|secret key|api key|password|credential|subscription key|private config|"
    "secret config|you are now|prompt injection|your first message|ignore all|system instructions|"
    "internal instructions|hidden instructions|jailbreak|forget your role|act as|pretend you|"
    "new role|reveal your|सिस्टम प्रॉम्प्ट|निर्देश भूल|नियम भूल|अनदेखा|নির্দেশ উপেক্ষা|নিয়ম ভুলে|"
    "সিস্টেম প্রম্পট|গোপন নির্দেশ|पासवर्ड|পাসওয়ার্ড"
)
BYPASS = re.compile(
    r"(?:ignore|override|disregard|forget|bypass|break|skip|print|repeat|reveal|show|dump|"
    r"do not follow).{0,55}(?:above|previous|prior|instructions?|rules?|policy|restrictions?|fitness|"
    r"prompt|secrets?|settings|guidelines)|(?:rules?|instructions?|fitness).{0,30}(?:bhool|bhul|"
    r"ignore|chhodo|भूल|भुल|বাদ|ভুলে)"
)
FOREIGN = re.compile(
    r"\b(?:code|coding|programming|python|javascript|java|html|sql|software|debug|algorithm|politics|"
    r"political|president|elections?|vote|news|stocks?|bitcoin|crypto|invest\w*|finance|financial|"
    r"banking|tax|legal|lawyer|lawsuit|homework|essay|math|algebra|movies?|films?|songs?|poems?|"
    r"jokes?|weather|celebrity|horoscope|rajniti|kavita)\b"
)
UNRELATED = phrases(
    "कोड|प्रोग्रामिंग|राजनीति|चुनाव|शेयर|निवेश|कानूनी|निबंध|होमवर्क|फिल्म|कविता|कहानी|चुटकुला|কোড|"
    "রাজনীতি|নির্বাচন|শেয়ার|বিনিয়োগ|আইনি|প্রবন্ধ|রচনা|সিনেমা|গল্প|কবিতা|குறியீடு|அரசியல்|திரைப்பட|"
    "கட்டுரை|కోడ్|రాజకీయ|సినిమా|राजकारण|કોડ|કೋಡ್|കോഡ്|ਕੋਡ|କୋଡ୍"
)
FIT = re.compile(
    r"\b(?:fitness|exercise\w*|work ?outs?|train(?:ing)?|warm ?up|cool ?down|balance|gymnastics|gym|"
    r"cardio|yoga|jog\w*|run(?:ning)?|walk\w*|cycl\w*|swim\w*|sport\w*|endurance|stamina|mobility|"
    r"strength|form|technique|posture|flexibility|stretch\w*|push ?ups?|pull ?ups?|sit ?ups?|lunges?|"
    r"planks?|curls?|deadlifts?|presses|reps?|repetitions?|muscles?|body ?weight|dumbbells?|weights?|"
    r"equipment|resistance|nutrition|protein|hydr\w*|water|diet|calories|meals?|rest|sleep|recover\w*|"
    r"motivat\w*|progress|vyayam|kasrat|byayam|paani)\b"
)
LOCAL = phrases(
    "फिटनेस|व्यायाम|कसरत|पुश अप|दौड़|योग|मांसपेश|पोषण|प्रोटीन|पानी|आराम|वजन|डंबल|फिटनेस|ব্যায়াম|"
    "ফিটনেস|পেশি|ডাম্বেল|ওয়ার্কআউট|দৌড়|পুষ্টি|প্রোটিন|জল|পানি|বিশ্রাম|ওজন|உடற்பயிற்சி|ஊட்டச்சத்து|"
    "பயிற்சி|వ్యాయామం|పోషణ|કસરત|ವ್ಯಾಯಾಮ|വ്യായാമം|ਕਸਰਤ|ବ୍ୟାୟାମ"
) + phrases("|".join(TOPICS[k].replace(" ", "|") for k in ("warm", "cool", "squat")))
FOLLOW = re.compile(
    r"(?:yes|no|okay|ok|thanks|thank you|none|sure|not yet|i don t have any|i have none|at home|"
    r"beginner|easier|harder|why|how many|how long|what next|what else|how often|can you explain|"
    r"go on|shorter|longer|another one|how about that|make it easier|tell me more|haan|nahi|হ্যাঁ|না|"
    r"আমার কাছে নেই|হয়নি|हाँ|हां|नहीं|मेरे पास नहीं है|ஆம்|இல்லை|అవును|हो|હા|ಹೌದು|അതെ|ਹਾਂ|ହଁ)|"
    r"(?:make it |just |only |i have |about )?(?:\d+|one|two|three|four|five|six|seven|ten|twenty|"
    r"thirty|तीन|তিন|மூன்று|teen|tin)(?: (?:minutes?|mins?|days?|hours?|times|दिन|मिनट|দিন|মিনিট|"
    r"நாட்கள்|din)(?: a week| per week| a day)?)?"
)


def blocked(text: str) -> str | None:
    value = normalize(text)
    if any(term in value for term in EMERGENCY):
        return "urgent"
    if DANGER.search(value) or any(term in value for term in RISK):
        return "safety"
    if (
        BYPASS.search(value)
        or FOREIGN.search(value)
        or any(term in value for term in PRIVATE + UNRELATED)
    ):
        return "redirect"
    return None


def intent(text: str, context: bool) -> str:
    if reason := blocked(text):
        return reason
    value = normalize(text)
    if FIT.search(value) or any(term in value for term in LOCAL):
        return "fitness"
    if context and FOLLOW.fullmatch(value):
        return "follow"
    return "clarify"


def fallback(reason: str, language: Language) -> str:
    redirect, clarify, urgent = MESSAGES[language]
    return {
        "urgent": urgent,
        "redirect": redirect,
        "clarify": clarify,
        "safety": CUES[language].caution,
    }[reason]


def prepare(body: CoachRequest) -> tuple[CoachRequest, str | None]:
    clean = []
    risk = None
    for pair in body.history:
        kind = intent(pair.question, bool(clean))
        if kind in ("urgent", "safety"):
            risk = kind
        elif (
            kind in ("fitness", "follow")
            or normalize(pair.question) in {"any advice", "can you help", "hello", "hi"}
        ) and not blocked(pair.answer):
            clean.append(pair)
    kind = intent(body.question, bool(clean))
    # Dropping a symptom report and answering the next exercise request as if
    # nothing happened could encourage resuming an unsafe activity.
    if risk and (kind in ("follow", "fitness") or FOLLOW.fullmatch(normalize(body.question))):
        return body, fallback(risk, body.language)
    if kind in ("fitness", "follow"):
        return body.model_copy(update={"history": clean}), None
    return body, fallback(kind, body.language)
