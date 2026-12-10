"""Small, dependency-free text helpers shared by the matching and verification agents."""
import re

# \w plus Indic blocks (Devanagari ... Sinhala) so Hindi/Telugu/Tamil words are not split apart
_WORD = re.compile(r"[\wऀ-෿]+", re.UNICODE)

STOP = {
    "a", "an", "the", "and", "or", "of", "in", "on", "at", "to", "for", "with", "near", "by", "from",
    "is", "are", "was", "were", "it", "its", "this", "that", "my", "i", "me", "we", "has", "have",
    "had", "be", "been", "found", "lost", "item", "one", "some", "very", "has", "there", "their",
    "your", "you", "got", "also", "but", "not", "no", "yes", "any", "all", "can", "will", "inside",
    "small", "big", "large", "left", "right",
}
SHADE_WORDS = {"dark", "light", "deep", "bright", "pale", "dull", "navy", "royal"}

COLOR_MAP = {
    "navy": "blue", "azure": "blue", "cobalt": "blue", "sky": "blue", "indigo": "blue", "turquoise": "blue",
    "maroon": "red", "burgundy": "red", "crimson": "red", "scarlet": "red", "pink": "red",
    "grey": "gray", "silver": "gray", "charcoal": "gray", "metallic": "gray",
    "beige": "beige", "tan": "beige", "khaki": "beige", "cream": "beige", "ivory": "beige", "brown": "brown",
    "violet": "purple", "lavender": "purple", "magenta": "purple",
    "gold": "yellow", "golden": "yellow", "mustard": "yellow",
    "olive": "green", "teal": "green", "lime": "green",
}
COLORS = {"red", "blue", "green", "yellow", "black", "white", "gray", "brown", "orange", "purple", "beige"}

_CATEGORY_GROUPS = [
    {"bag", "backpack", "rucksack", "handbag", "satchel", "tote", "schoolbag", "duffel", "sling"},
    {"phone", "smartphone", "mobile", "cellphone", "iphone", "android"},
    {"wallet", "purse", "cardholder", "billfold"},
    {"key", "keys", "keychain", "keyring", "fob"},
    {"laptop", "macbook", "computer", "chromebook"},
    {"headphones", "headphone", "earphones", "earbuds", "earbud", "airpods", "headset"},
    {"watch", "smartwatch", "wristwatch"},
    {"glasses", "spectacles", "eyeglasses", "sunglasses"},
    {"bottle", "flask", "tumbler", "thermos"},
    {"card", "id", "idcard", "badge"},
    {"book", "notebook", "textbook", "diary", "journal"},
    {"jacket", "coat", "hoodie", "sweater", "jersey", "sweatshirt"},
    {"umbrella"},
    {"charger", "cable", "adapter", "powerbank"},
    {"calculator"},
]


def stem(w: str) -> str:
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        return w[:-1]
    return w


def tokens(text, min_len: int = 2) -> set:
    if not text:
        return set()
    out = set()
    for w in _WORD.findall(str(text).lower()):
        if len(w) < min_len or w in STOP:
            continue
        out.add(stem(w))
    return out


def overlap(a: set, b: set):
    """0..1 similarity: half Jaccard, half containment (so short vs long text can still match).
    None when either side has no data."""
    if not a or not b:
        return None
    inter = len(a & b)
    jac = inter / len(a | b)
    cont = inter / min(len(a), len(b))
    return 0.5 * jac + 0.5 * cont


def base_colors(values) -> set:
    out = set()
    for v in values or []:
        for w in _WORD.findall(str(v).lower()):
            if w in SHADE_WORDS and w != "navy":
                continue
            w = COLOR_MAP.get(w, w)
            if w in COLORS:
                out.add(w)
    return out


_GROUP_INDEX = {}
for _i, _g in enumerate(_CATEGORY_GROUPS):
    for _w in _g:
        _GROUP_INDEX[stem(_w)] = _i


def _cat_groups(text) -> set:
    return {_GROUP_INDEX[t] for t in tokens(text) if t in _GROUP_INDEX}


def category_similarity(a, b):
    """1.0 same wording, 0.9 same family (bag~backpack), 0.6 partial wording overlap, else 0. None if missing."""
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return None
    if ta == tb:
        return 1.0
    if _cat_groups(a) & _cat_groups(b):
        return 0.9
    if ta <= tb or tb <= ta or (ta & tb):
        return 0.6
    return 0.0
