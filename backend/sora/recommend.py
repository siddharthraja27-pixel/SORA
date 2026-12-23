"""Recommendation generation: a fixed rule table keyed on the CPCB category. No model, no guessing."""

VERDICTS = ["Fine", "Take care", "Cut back", "Avoid"]
ASSUMPTIONS = [
    "Based on a 24-hour average at one monitoring station; air near you, or at a particular hour, may differ.",
    "General public-health guidance, not medical advice. Follow your doctor if you have heart or lung disease.",
]

# Verdict index per category (Good..Severe).
STRENUOUS = [0, 0, 1, 2, 3, 3]
GENTLE = [0, 0, 0, 1, 2, 2]

# id, label, levels, headline per verdict, advice per verdict
ACTIVITIES = [
    ("walk", "Walking", GENTLE,
     ["A good day for a walk", "A fair day for a walk", "A day to keep walks short", "Not a day to walk outside"],
     ["Conditions were relatively favourable for walking outdoors.",
      "Choose quieter streets. A well-fitted N95 mask reduces particle exposure.",
      "Keep time outdoors short and wear a well-fitted N95 mask.", "Stay indoors where you can."]),
    ("run", "Running", STRENUOUS,
     ["A good day for a run", "Run, but listen to your body", "A day to run less, or indoors", "Not a day to run outside"],
     ["A normal run was reasonable.", "Keep the session, but ease off if you cough or feel tight-chested.",
      "Shorten it, lower the intensity, or move indoors.", "Move your run indoors."]),
    ("cycle", "Cycling", STRENUOUS,
     ["A good day for a ride", "Ride, but take care", "A day to ride less", "Not a day to cycle outside"],
     ["A normal ride was reasonable.", "Prefer routes away from heavy traffic and ease off if you feel symptoms.",
      "Keep the ride short and easy, or train indoors.", "Skip the ride or train indoors."]),
    ("sport", "Outdoor sports", STRENUOUS,
     ["A good day for outdoor sport", "Play, but take breaks", "A day to shorten the game", "Not a day for outdoor sport"],
     ["Outdoor games were reasonable.", "Take more breaks and watch players with asthma.",
      "Shorten play, lower the intensity, or move indoors.", "Move play indoors."]),
]

OTHERS = [
    ("children", "Children playing outside", STRENUOUS,
     ["Outdoor play is fine.", "Watch children with asthma and keep play away from busy roads.",
      "Prefer shorter, calmer play outside.", "Keep play indoors."]),
    ("sensitive", "If you have asthma, heart or lung disease", [0, 1, 2, 3, 3, 3],
     ["Carry on as usual.", "Unusually sensitive people may notice mild symptoms.",
      "Limit heavy exertion outdoors and keep medication with you.", "Stay indoors where you can."]),
    ("ventilate", "Opening windows", STRENUOUS,
     ["Air your home freely.", "Air rooms briefly, preferably at the cleaner hours.",
      "Keep windows mostly closed, especially facing traffic.",
      "Keep windows closed. Use a HEPA purifier if you have one."]),
]


def _entry(key, label, category, level, advice):
    return {"id": f"rule.{key}.cat{category}", "key": key, "activity": label, "level": level,
            "verdict": VERDICTS[level], "advice": advice}


def recommend(category):
    if category is None:
        return []
    out = [{**_entry(k, label, category, levels[category], advice[levels[category]]), "group": "activity",
            "headline": heads[levels[category]]} for k, label, levels, heads, advice in ACTIVITIES]
    out += [{**_entry(k, label, category, levels[category], advice[levels[category]]), "group": "other",
             "headline": None} for k, label, levels, advice in OTHERS]
    return out
