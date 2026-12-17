"""
Shock radar: reads one news headline (English or Bangla) and answers
  - what happened:   export_ban | export_restriction | duty_hike | none
  - to which product and by which country
  - how sure it is (0..1)

How it works
1. Finder (word lists in app/data/radar_lexicon.json): which commodity and country are
   named? A new commodity needs a few words in that file, no code and no retraining.
2. Masking: the names are replaced by the words COMMODITY and COUNTRY, so the model
   learns the *pattern* ("COUNTRY bans COMMODITY exports") and also works for products
   and countries it never saw in training.
3. Model: TF-IDF (words + pieces of words, which suits Bangla endings) + logistic
   regression, trained by training/train_classifier.py.
4. Rules: a short list of clear phrases ("lifts the ban", "rules out", "তুলে নিল").
   The answer is a weighted mix of the model and the rules. The rules matter most for
   good news about a ban, which looks almost the same as bad news to a word-based model.

What the labels mean
  export_ban          exports stopped (or an existing ban extended / still in force)
  export_restriction  quota, licence, minimum export price, or an official plan to restrict or ban
  duty_hike           a higher import or export duty / tariff
  none                everything else, including bans that are lifted, denied or only rumoured
"""

from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Iterable

LABELS = ["export_ban", "export_restriction", "duty_hike", "none"]
LEXICON_FILE = Path(__file__).resolve().parent.parent / "data" / "radar_lexicon.json"
W_MODEL, W_RULES = 0.6, 0.4
HOME_COUNTRY = "Bangladesh"

_BN = "ঀ-৿"


def normalize(text: str) -> str:
    """One spelling for the same text (Bangla letters such as য় have two encodings), lower case, single spaces."""
    text = unicodedata.normalize("NFC", text).replace("‌", "").replace("‍", "")
    text = text.replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", text).strip().lower()


@lru_cache(maxsize=1)
def lexicon() -> dict:
    return json.loads(LEXICON_FILE.read_text(encoding="utf-8"))


# Bangla grammar endings that may follow a product name (চিনি -> চিনির, চাল -> চালের). Anything else is another
# word: চালু ("started") is not rice, আদালত ("court") and আদায় ("collect") are not ginger.
_BN_ENDINGS = "(?:র|ের|কে|তে|ে|ও|ই|রও|েরও)?"


def _pattern(words: Iterable[str], strict: bool) -> re.Pattern | None:
    """English: whole words. Bangla: the word plus a grammar ending (strict) or any ending (ভারত -> ভারতীয়)."""
    parts = []
    for w in sorted({normalize(w) for w in words if w and w.strip()}, key=len, reverse=True):
        if re.search(f"[{_BN}]", w):
            ending = rf"{_BN_ENDINGS}(?![{_BN}])" if strict else rf"[{_BN}]*"
            parts.append(rf"(?<![{_BN}]){re.escape(w)}{ending}")
        else:
            parts.append(rf"(?<![a-z0-9]){re.escape(w)}(?:'s|s')?(?![a-z0-9])")
    return re.compile("|".join(parts)) if parts else None


def _find(text: str, table: dict[str, Iterable[str]], strict: bool) -> list[tuple[int, int, str]]:
    """(start, end, key) for every name in the text, in reading order, without overlaps."""
    hits = []
    for key, words in table.items():
        pat = _pattern(words, strict)
        if pat:
            hits += [(m.start(), m.end(), key) for m in pat.finditer(text)]
    hits.sort(key=lambda h: (h[0], -(h[1] - h[0])))
    out: list[tuple[int, int, str]] = []
    for h in hits:
        if not out or h[0] >= out[-1][1]:
            out.append(h)
    return out


def find_entities(text: str, extra_commodities: dict[str, list[str]] | None = None):
    """text must already be normalized. Returns (commodity hits, country hits)."""
    lex = lexicon()
    commodities = {k: v["en"] + v["bn"] for k, v in lex["commodities"].items()}
    for key, names in (extra_commodities or {}).items():
        # names from the database are only needed for commodities the word list does not know:
        # a listed one ("oil") has deliberately precise words there
        if key not in commodities:
            commodities[key] = list(names)
    countries = {k: v["en"] + v["bn"] for k, v in lex["countries"].items()}
    return _find(text, commodities, strict=True), _find(text, countries, strict=False)


def mask(text: str, extra_commodities: dict[str, list[str]] | None = None) -> str:
    """Headline -> pattern text the model sees."""
    text = normalize(text)
    commodity_hits, country_hits = find_entities(text, extra_commodities)
    spans = [(s, e, " COMMODITY ") for s, e, _ in commodity_hits]
    spans += [(s, e, " HOMECOUNTRY " if k == HOME_COUNTRY else " COUNTRY ") for s, e, k in country_hits]
    for s, e, token in sorted(spans, reverse=True):
        text = text[:s] + token + text[e:]
    text = re.sub(r"[0-9০-৯][0-9০-৯.,]*", " NUM ", text)
    text = re.sub(rf"[^A-Za-z{_BN}\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


# ---------------------------------------------------------------------------
# Rules (work on the normalized text)
# ---------------------------------------------------------------------------
_BAN_EN = r"(?:bans?|banned|banning|prohibit\w*|embargo\w*|halt(?:s|ed)?|suspend(?:s|ed)?|suspension|stop(?:s|ped)?|block(?:s|ed)?|freez(?:e|es|ing)|froze|frozen)"
_CURB_EN = r"(?:curb(?:s|ed)?|restrict(?:s|ed|ion|ions)?|quotas?|limit(?:s|ed)?|cap(?:s|ped)?|minimum export price|mep|export licen[cs]\w*|tighten\w*|clamps? down|clampdown)"
_DUTY_EN = r"(?:dut(?:y|ies)|tariffs?|lev(?:y|ies)|tax(?:es)?|cess)"
_BAN_BN = r"(?:নিষিদ্ধ|নিষেধাজ্ঞা|(?:রপ্তানি|রফতানি)\S* (?:\S+ )?(?:বন্ধ|স্থগিত))"
_CURB_BN = r"(?:সীমিত|কড়াকড়ি|বিধিনিষেধ|কোটা|ন্যূনতম রপ্তানি মূল্য|নিয়ন্ত্রণ আরোপ|লাইসেন্স)"
_EXPORT = r"(?:export\w*|shipment\w*|রপ্তানি|রফতানি)"

_NOT_EASED = re.compile(
    r"(?:not|won't|no plans?|refus\w*|declin\w*|reject\w*|rules? out|unlikely) (?:\w+ ){0,3}"
    r"(?:lift|withdraw|eas|relax|remov|scrap|resum|end)"
    r"|(?:তুলছে না|তুলবে না|প্রত্যাহার করবে না|প্রত্যাহার করছে না|উঠছে না)")
_EASED = re.compile(
    rf"(?:lift(?:s|ed|ing)?|withdr[ae]w\w*|scrap(?:s|ped)?|remov(?:e|es|ed|ing)|eas(?:e|es|ed|ing)|relax(?:es|ed|ing)?|revok(?:e|es|ed)"
    rf"|ends?|ended) (?:\S+ ){{0,6}}?(?:{_BAN_EN}|{_CURB_EN}|{_DUTY_EN})"
    rf"|(?:{_BAN_EN}|{_CURB_EN}|{_DUTY_EN}) (?:\S+ ){{0,5}}?(?:lifted|withdrawn|scrapped|removed|eased|relaxed|revoked|waived|ends|ended|expires?)"
    rf"|resum(?:e|es|ed|ing|ption)|(?:allow|permit)(?:s|ed)? (?:\S+ ){{0,6}}?export|exports? (?:\S+ ){{0,2}}?(?:allowed|permitted)"
    rf"|(?:cut|slash|reduc|lower|waiv|halv)\w* (?:\S+ ){{0,6}}?{_DUTY_EN}|{_DUTY_EN} (?:\S+ ){{0,2}}?(?:cut|reduced|waiver|slashed)"
    rf"|তুলে নি|তুলে নে|উঠে গে|উঠে যা|উঠল|প্রত্যাহার|শিথিল|অনুমতি|পুনরায় (?:শুরু|চালু)|আবার (?:শুরু|চালু)|শুল্ক\S* (?:\S+ ){{0,2}}?(?:কমা|কমল|হ্রাস|মওকুফ|ছাড়)")
_DENIED = re.compile(
    rf"rules? out|no plans?|den(?:y|ies|ied)|rumou?rs?|fake|false|not (?:to |be |been |going to )*(?:{_BAN_EN}|{_CURB_EN})|won't (?:{_BAN_EN}|{_CURB_EN})"
    rf"|no (?:{_BAN_EN}|{_CURB_EN})|not (?:considering|planning|mulling|weighing)|fears? (?:fades?|eased?|recedes?)|urg(?:e|es|ed) (?:\S+ ){{0,4}}?(?:to|not)|holidays?|ছুটি|গুজব|পরিকল্পনা নেই|সিদ্ধান্ত হয়নি|নিষিদ্ধ কর(?:ছে|বে|া হয়)? ?না|বন্ধ কর(?:ছে|বে) না|ভিত্তিহীন")
_PLANNED = re.compile(
    r"consider\w*|mulls?|mulling|weighs?|may |might |could |plans? to|planning|propos\w*|likely to|hints?"
    r"|ভাবছে|বিবেচনা|পরিকল্পনা|করতে পারে|হতে পারে|ইঙ্গিত|প্রস্তাব")
_IMPORT_SIDE = re.compile(
    rf"(?:{_BAN_EN}|{_CURB_EN}) (?:\S+ ){{0,4}}?import|import (?:ban|curb|restriction|quota)|আমদানি\S* (?:\S+ )?(?:{_BAN_BN[3:-1]})")
_DUTY_UP = re.compile(
    rf"(?:rais|hik|increas|impos|doubl|slap|lev(?:y|ies)|introduc|higher|announc|sets?|puts?)\w* (?:\S+ ){{0,7}}?{_DUTY_EN}"
    rf"|{_DUTY_EN} (?:\S+ ){{0,7}}?(?:raised|hiked?|hikes|increased?|doubled|imposed|up\b|rises?|goes up)"
    r"|শুল্ক\S* (?:\S+ ){0,3}?(?:বাড়|বৃদ্ধি|আরোপ|দ্বিগুণ|বসা)|(?:বাড়তি|অতিরিক্ত|নতুন) (?:\S+ )?শুল্ক")
_HAS_BAN = re.compile(rf"(?<![a-z]){_BAN_EN}(?![a-z])|{_BAN_BN}")
_HAS_CURB = re.compile(rf"(?<![a-z]){_CURB_EN}(?![a-z])|{_CURB_BN}")
_HAS_EXPORT = re.compile(_EXPORT)


def rule_label(text: str) -> tuple[str, float, str]:
    """(label, strength 0..1, reason) from clear phrases. strength 0 = no opinion."""
    t = normalize(text)
    if _NOT_EASED.search(t) and (_HAS_BAN.search(t) or _HAS_CURB.search(t)):
        return ("export_ban" if _HAS_BAN.search(t) else "export_restriction"), 0.9, "measure stays in force"
    if _DENIED.search(t):
        return "none", 1.0, "denied or only a rumour"
    if _EASED.search(t):
        return "none", 1.0, "measure lifted or eased"
    exports = bool(_HAS_EXPORT.search(t))
    if not exports and _IMPORT_SIDE.search(t):
        return "none", 0.8, "about imports of another country, not exports"
    if exports and _HAS_BAN.search(t):
        if _PLANNED.search(t):
            return "export_restriction", 0.9, "a ban is planned, not in force"
        return "export_ban", 1.0, "exports stopped"
    if _DUTY_UP.search(t):
        return "duty_hike", 1.0, "duty raised"
    if exports and _HAS_CURB.search(t):
        return "export_restriction", 0.9, "exports limited"
    return "none", 0.35, "no trade measure mentioned"


def _rule_probs(text: str) -> tuple[dict[str, float], str]:
    label, strength, reason = rule_label(text)
    spread = (1.0 - strength) / len(LABELS)
    return {l: spread + (strength if l == label else 0.0) for l in LABELS}, reason


def _actor(text: str, hits: list[tuple[int, int, str]]) -> str | None:
    """The country that took the measure, not the one that suffers from it."""
    if not hits:
        return None
    measure = _HAS_BAN.search(text) or _HAS_CURB.search(text) or re.search(_DUTY_EN, text)
    names = {h[2] for h in hits}
    if len(names) == 1:
        # "Onion export ban hurts Bangladesh importers": Bangladesh is the victim, the actor is not named
        if names == {HOME_COUNTRY} and measure and measure.end() <= hits[0][0]:
            return None
        return hits[0][2]
    # "to Bangladesh", "in Bangladesh", "from Malaysia" are places, not the actor
    actors = [h for h in hits if not re.search(r"(?:\bto|\binto|\bin|\bfor|\bfrom|\bwith) (?:the )?$", text[:h[0]])
              and not re.search(r"(?:শে|তে)$", text[h[0]:h[1]])]
    actors = actors or hits
    if measure:
        before = [h for h in actors if h[1] <= measure.start() + 1]
        if before:
            return before[-1][2]          # the last country named before "bans / restricts / duty"
    return actors[0][2]


class NewsClassifier:
    def __init__(self, artifact: dict | None):
        self._pipe = artifact["pipeline"] if artifact else None
        self.version = artifact["version"] if artifact else "radar-rules-fallback"

    @property
    def is_trained(self) -> bool:
        return self._pipe is not None

    def model_probs(self, masked: str) -> dict[str, float]:
        p = self._pipe.predict_proba([masked])[0]
        return dict(zip(self._pipe.classes_, (float(x) for x in p)))

    def classify(self, headline: str, extra_commodities: dict[str, list[str]] | None = None) -> dict:
        text = normalize(headline)
        commodity_hits, country_hits = find_entities(text, extra_commodities)
        rules, reason = _rule_probs(text)
        if self._pipe is not None:
            model = self.model_probs(mask(text, extra_commodities))
            probs = {l: W_MODEL * model.get(l, 0.0) + W_RULES * rules[l] for l in LABELS}
        else:
            probs = rules
        label = max(LABELS, key=lambda l: probs[l])
        if rules["none"] >= 0.95:      # clearly lifted / denied: never raise an alarm
            label = "none"
        commodities = list(dict.fromkeys(h[2] for h in commodity_hits))
        return dict(
            commodity_id=commodities[0] if commodities else None,
            commodity_ids=commodities,
            country=_actor(text, country_hits),
            event_type=label,
            confidence=round(min(max(probs[label], 0.0), 1.0), 3),
            reason=reason if label == max(LABELS, key=lambda l: rules[l]) else "wording is similar to known cases",
            model_version=self.version,
            used_fallback=not self.is_trained,
        )
