import json
import os
import sys
import unittest
from decimal import Decimal

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))
import logic  # noqa: E402

SEED = os.path.join(os.path.dirname(__file__), "..", "src", "seed", "rajasthan.json")


def load_items():
    with open(SEED, encoding="utf-8") as f:
        data = json.load(f)
    items = [{**p, "type": "place"} for p in data["places"]]
    items += [{**c, "type": "craft", "name": c["craft"]} for c in data["crafts"]]
    return data, items


class ExtractJson(unittest.TestCase):
    def test_plain(self):
        self.assertEqual(logic.extract_json('{"a": 1}'), {"a": 1})

    def test_fenced_with_chatter(self):
        text = 'Sure! Here it is:\n```json\n{"a": {"b": [1, 2]}}\n```\nHope this helps.'
        self.assertEqual(logic.extract_json(text), {"a": {"b": [1, 2]}})

    def test_no_json(self):
        with self.assertRaises(ValueError):
            logic.extract_json("no json here")


class Planner(unittest.TestCase):
    def setUp(self):
        self.data, self.items = load_items()
        self.names = {c["id"]: c["name"] for c in self.data["cities"]}

    def test_allocate_days(self):
        self.assertEqual(logic.allocate_days(["a", "b"], 5), ["a", "a", "a", "b", "b"])
        self.assertEqual(logic.allocate_days(["a", "b", "c"], 2), ["a", "b"])
        self.assertEqual(logic.allocate_days([], 2), ["jaipur", "jaipur"])

    def test_validate_filters_unknown_wrong_city_and_duplicates(self):
        raw = {"title": "T", "days": [
            {"theme": "Old city", "stops": [
                {"id": "jai-hawa-mahal", "time": "09:00", "duration_min": 45, "why": "x"},
                {"id": "made-up", "time": "10:00"},
                {"id": "jai-hawa-mahal", "time": "11:00"},
                {"id": "jod-mehrangarh", "time": "12:00"},          # wrong city for day 1
                {"id": "c-jai-blue-pottery", "time": "18:30", "duration_min": "abc"},
            ]},
            {"stops": [{"id": "jod-mehrangarh", "slot": "morning", "time": "09:00"},
                       {"id": "jod-clock-tower", "time": "17:00"}]},
        ]}
        out = logic.validate_itinerary(raw, self.items, ["jaipur", "jodhpur"], "balanced")
        day1 = [s["id"] for s in out["days"][0]["stops"]]
        self.assertEqual(day1, ["jai-hawa-mahal", "c-jai-blue-pottery"])
        self.assertEqual(out["days"][0]["stops"][1]["slot"], "Evening")
        self.assertEqual(out["days"][1]["stops"][0]["slot"], "Morning")
        self.assertEqual(out["days"][1]["city"], "jodhpur")

    def test_validate_tops_up_empty_days(self):
        raw = {"days": [{"stops": [{"id": "jai-amer-fort"}, {"id": "jai-hawa-mahal"}]}, {"stops": []}]}
        out = logic.validate_itinerary(raw, self.items, ["jaipur", "udaipur"], "relaxed")
        self.assertEqual(len(out["days"]), 2)
        self.assertGreaterEqual(len(out["days"][1]["stops"]), 2)
        self.assertTrue(all(s["id"].startswith(("udr-", "c-udr-")) for s in out["days"][1]["stops"]))

    def test_validate_all_invalid(self):
        with self.assertRaises(ValueError):
            logic.validate_itinerary({"days": [{"stops": [{"id": "x"}]}]}, self.items, ["jaipur"], "balanced")

    def test_backup_planner_multi_city(self):
        day_cities = logic.allocate_days(["jaipur", "jodhpur", "jaisalmer"], 5)
        raw = logic.rule_based_itinerary(self.items, day_cities, self.names, ["Crafts", "Food"],
                                         "pottery and street food", "packed", include=["jod-osian"])
        plan = logic.validate_itinerary(raw, self.items, day_cities, "packed")
        self.assertEqual(len(plan["days"]), 5)
        ids = [s["id"] for d in plan["days"] for s in d["stops"]]
        self.assertEqual(len(ids), len(set(ids)), "no repeated stops")
        self.assertIn("jod-osian", ids)
        for d in plan["days"]:
            self.assertTrue(any(s["id"].startswith("c-") for s in d["stops"]), f"day {d['day']} needs a maker")
            self.assertTrue(all(next(i for i in self.items if i["id"] == s["id"])["city"] == d["city"]
                                for s in d["stops"]))

    def test_pace_controls_stop_count(self):
        relaxed = logic.rule_based_itinerary(self.items, ["jaipur"], self.names, [], "", "relaxed")
        packed = logic.rule_based_itinerary(self.items, ["jaipur"], self.names, [], "", "packed")
        self.assertLess(len(relaxed["days"][0]["stops"]), len(packed["days"][0]["stops"]))


class Misc(unittest.TestCase):
    def test_haversine_hawa_mahal_to_amer(self):
        km = logic.haversine_km((26.9239, 75.8267), (26.9855, 75.8513))
        self.assertTrue(6 < km < 8, km)

    def test_city_travel_jodhpur_jaisalmer(self):
        t = logic.city_travel((26.2389, 73.0243), (26.9157, 70.9083))
        self.assertTrue(220 < t["distance_km"] < 320, t)

    def test_straight_line_route(self):
        r = logic.straight_line_route([(26.92, 75.82), (26.98, 75.85)])
        self.assertEqual(r["source"], "estimate")
        self.assertEqual(r["line"][0], [75.82, 26.92])   # lng, lat order for maps
        self.assertGreater(r["duration_min"], 0)

    def test_decimal_roundtrip(self):
        d = logic.to_ddb({"lat": 26.9, "n": 3})
        self.assertIsInstance(d["lat"], Decimal)
        self.assertEqual(logic.from_ddb(d), {"lat": 26.9, "n": 3})

    def test_clamp_days(self):
        self.assertEqual(logic.clamp_days("99"), logic.MAX_DAYS)
        self.assertEqual(logic.clamp_days(None), 3)
        self.assertEqual(logic.clamp_days(0), 1)

    def test_devanagari(self):
        self.assertTrue(logic.has_devanagari("मैं नीली मिट्टी के बर्तन बनाता हूँ"))
        self.assertFalse(logic.has_devanagari("blue pottery"))

    def test_listing_sanitised(self):
        out = logic.listing_from_model({"title": "x" * 500, "process": ["a", "", None, "b"],
                                        "photo_check": {"matches_craft": True, "confidence": "VERY"}})
        self.assertEqual(len(out["title"]), 100)
        self.assertEqual(out["process"], ["a", "b"])
        self.assertEqual(out["photo_check"]["confidence"], "low")


class SeedData(unittest.TestCase):
    def test_seed_is_valid(self):
        data, items = load_items()
        city_ids = {c["id"] for c in data["cities"]}
        self.assertEqual(len(city_ids), 6)
        ids = [i["id"] for i in items]
        self.assertEqual(len(ids), len(set(ids)), "duplicate ids")
        for item in items:
            self.assertIn(item["city"], city_ids, item["id"])
            self.assertTrue(24.0 < item["lat"] < 28.5 and 70.0 < item["lng"] < 77.0, item["id"])
            self.assertTrue(item.get("desc") and item.get("photo_q"), item["id"])
        for p in data["places"]:
            self.assertIn(p["category"], {"heritage", "food", "craft", "hidden", "culture"}, p["id"])
        for city in city_ids:
            self.assertTrue(any(c["city"] == city for c in data["crafts"]), f"{city} needs a craft")
        self.assertEqual(len(logic.catalog_for_prompt(items)), len(items))


if __name__ == "__main__":
    unittest.main()
