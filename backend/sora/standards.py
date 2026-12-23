"""Reference thresholds. Every verdict SORA shows traces back to a value here."""

POLLUTANTS = {
    "pm25": {"label": "PM2.5", "name": "Fine particles", "unit": "µg/m³", "csv": "PM2.5",
             "plain": "Particles under 2.5 thousandths of a millimetre, from vehicles, fires, industry and chemistry in the air. Small enough to travel deep into the lungs."},
    "pm10": {"label": "PM10", "name": "Coarse and fine dust", "unit": "µg/m³", "csv": "PM10",
             "plain": "Particles under 10 thousandths of a millimetre, including road and construction dust. They irritate the nose, throat and airways."},
    "no2": {"label": "NO₂", "name": "Nitrogen dioxide", "unit": "µg/m³", "csv": "NO2",
            "plain": "A gas mostly from burning fuel, especially traffic. It can inflame airways and worsen asthma."},
    "so2": {"label": "SO₂", "name": "Sulphur dioxide", "unit": "µg/m³", "csv": "SO2",
            "plain": "A gas from burning coal and oil. It can tighten the airways, particularly for people with asthma."},
    "co": {"label": "CO", "name": "Carbon monoxide", "unit": "mg/m³", "csv": "CO",
           "plain": "A gas from incomplete burning. It reduces how much oxygen the blood can carry."},
    "o3": {"label": "O₃", "name": "Ground-level ozone", "unit": "µg/m³", "csv": "Ozone",
           "plain": "A gas formed when sunlight acts on other pollutants. It can cause coughing and discomfort when breathing deeply."},
    "nh3": {"label": "NH₃", "name": "Ammonia", "unit": "µg/m³", "csv": "NH3",
            "plain": "A gas largely from agriculture and waste. It helps form fine particles."},
}

# CO and O3 are judged on the day's highest 8-hour average; everything else on the 24-hour mean.
EIGHT_HOUR = {"co", "o3"}

WHO = {"pm25": 15, "pm10": 45, "no2": 25, "so2": 40, "co": 4, "o3": 100}  # WHO AQG 2021, short term
WHO_ANNUAL = {"pm25": 5, "pm10": 15, "no2": 10}
NAAQS = {"pm25": 60, "pm10": 100, "no2": 80, "so2": 80, "co": 2, "o3": 100, "nh3": 400}  # India 2009
NAAQS_ANNUAL = {"pm25": 40, "pm10": 60, "no2": 40, "so2": 50, "nh3": 100}

CATEGORIES = ["Good", "Satisfactory", "Moderate", "Poor", "Very poor", "Severe"]
INDEX_BANDS = [0, 50, 100, 200, 300, 400, 500]
# CPCB National AQI breakpoints. The last value caps the open-ended "Severe" band.
BREAKPOINTS = {
    "pm25": [0, 30, 60, 90, 120, 250, 380],
    "pm10": [0, 50, 100, 250, 350, 430, 510],
    "no2": [0, 40, 80, 180, 280, 400, 520],
    "so2": [0, 40, 80, 380, 800, 1600, 2100],
    "co": [0, 1, 2, 10, 17, 34, 50],
    "o3": [0, 50, 100, 168, 208, 748, 939],
    "nh3": [0, 200, 400, 800, 1200, 1800, 2400],
}

SOURCES = [
    "World Health Organization, Global Air Quality Guidelines (2021)",
    "Central Pollution Control Board (India), National Ambient Air Quality Standards (2009)",
    "Central Pollution Control Board (India), National Air Quality Index (2014)",
]


def sub_index(pollutant, value):
    bp = BREAKPOINTS[pollutant]
    for i in range(6):
        if value <= bp[i + 1]:
            lo, hi = INDEX_BANDS[i], INDEX_BANDS[i + 1]
            return lo + (hi - lo) * (value - bp[i]) / (bp[i + 1] - bp[i])
    return 500.0


def category_of_index(index):
    for i, upper in enumerate(INDEX_BANDS[1:]):
        if index <= upper:
            return i
    return 5


def category_of(pollutant, value):
    return category_of_index(sub_index(pollutant, value))
